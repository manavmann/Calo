import { randomBytes } from "node:crypto";
import { CANVAS_ORIGIN, type CaloEvent } from "@calo/core";
import { and, eq, gt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { db } from "./db.ts";
import { canvasConnections, pairingCodes, users } from "./schema.ts";
import { hashToken, requireSession } from "./session.ts";
import { recordSync } from "./sync-run.ts";
import { FEED_FUTURE_DAYS, FEED_PAST_DAYS, ingestFeedEvents } from "./sync.ts";

// Mounted at /api/extension. Where the browser extension pairs with a
// student's account, then posts the events it parsed from the student's
// Canvas calendar feed. The extension finds the feed's URL with the student's
// logged-in Canvas session and keeps it to itself: neither the URL nor
// Canvas's cookies leave the browser. All that arrives here is the events,
// and Calo's own device token.
export const extension = new Hono();

const DAY_MS = 24 * 60 * 60 * 1000;

// The extension calls /pair and /ingest from its own chrome-extension://
// origin, and its host permissions only cover Canvas, so these two answer
// CORS. Any origin may call them: neither reads cookies, so a web page calling
// them can do nothing a direct request couldn't. The session-cookie route
// below, /pairing-code, stays same-origin only.
const extensionCors = cors({
  origin: "*",
  allowMethods: ["POST"],
  allowHeaders: ["Authorization", "Content-Type"],
  maxAge: 24 * 60 * 60,
});
extension.use("/pair", extensionCors);
extension.use("/ingest", extensionCors);

// Long enough to switch to the extension and paste the code in.
const PAIRING_CODE_TTL_MS = 10 * 60 * 1000;

// How far the extension's clock may be from the server's (see
// isFeedWindow). A computer set to the wrong timezone is off by up to a
// day; one off by more has a window that can't be trusted.
const CLOCK_SKEW_MS = 2 * DAY_MS;

// Makes a code for the student to paste into the extension, replacing any
// they haven't used. The code only hands over the device token: what the
// student copies stops working once used or after 10 minutes, and the token
// that lasts goes straight from /pair into the extension, never on screen.
extension.post("/pairing-code", requireSession, async (c) => {
  // 256 random bits, like a session token, so /pair needs no rate limit.
  const code = randomBytes(32).toString("base64url");
  const values = {
    codeHash: hashToken(code),
    expiresAt: new Date(Date.now() + PAIRING_CODE_TTL_MS),
  };
  await db
    .insert(pairingCodes)
    .values({ userId: c.get("user").id, ...values })
    .onConflictDoUpdate({ target: pairingCodes.userId, set: values });
  return c.json({ code, expiresAt: values.expiresAt });
});

// Trades a pairing code for a device token. No session: the code is the
// credential. Pairing makes the extension the student's Canvas connection,
// replacing a token, a feed, or an extension paired before, whose device
// token stops working.
extension.post("/pair", async (c) => {
  const body = await c.req.json().catch(() => null);
  // Trimmed, since it's pasted.
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  // 256 random bits, stored only hashed, like a session token.
  const token = randomBytes(32).toString("base64url");
  const deviceTokenHash = hashToken(token);

  const email = await db.transaction(async (tx) => {
    // Deleting the code is what makes it single use: of two requests with the
    // same code at once, only one gets the row back.
    const [redeemed] = await tx
      .delete(pairingCodes)
      .where(
        and(eq(pairingCodes.codeHash, hashToken(code)), gt(pairingCodes.expiresAt, new Date())),
      )
      .returning({ userId: pairingCodes.userId });
    if (!redeemed) {
      return null;
    }
    const { userId } = redeemed;
    await tx
      .insert(canvasConnections)
      .values({ userId, method: "extension", deviceTokenHash })
      .onConflictDoUpdate({
        target: canvasConnections.userId,
        set: { method: "extension", secret: null, deviceTokenHash, connectedAt: sql`now()` },
      });
    const [user] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId));
    return user!.email;
  });

  // Unknown, used, and expired codes all get the same answer.
  if (email === null) {
    return c.json({ error: "This code doesn't work. Make a new one and paste it in." }, 400);
  }
  // The email is so the extension can show whose account it's paired with: a
  // student talked into pasting someone else's code can see it.
  return c.json({ token, email });
});

// The extension's only credential, as a bearer token. One that's unknown or
// was replaced gets the same 401 as none at all.
const requireDevice = createMiddleware<{ Variables: { userId: string } }>(async (c, next) => {
  const token = c.req.header("Authorization")?.match(/^Bearer (\S+)$/)?.[1];
  const [row] = token
    ? await db
        .select({ userId: canvasConnections.userId })
        .from(canvasConnections)
        .where(eq(canvasConnections.deviceTokenHash, hashToken(token)))
    : [];
  if (!row) {
    return c.json({ error: "unauthorized" }, 401);
  }
  c.set("userId", row.userId);
  await next();
});

// The most a body may hold. A student's feed covers 13 months, a few hundred
// items for a full course load; these leave room for far more than that while
// bounding what one request can make the server parse and write.
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_EVENTS = 2000;
const MAX_TEXT = 1000;
const MAX_URL = 2048;

// What parseCanvasFeed makes: an id is its kind and a Canvas id, and the feed
// only has assignments (quizzes and graded discussions included) and events.
const EVENT_ID = /^(assignment|event)-\d{1,20}$/;
// UTC to the second, as parseCanvasFeed writes it. Date.parse would also take
// local times and other shapes, which could land a deadline somewhere else.
const UTC_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

// The body is { start, end, events, ambiguousIds }: when the extension fetched
// the feed, as the window Canvas serves around that moment, and what
// parseCanvasFeed made of it. It's checked in full before anything is written.
extension.post(
  "/ingest",
  bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => c.json({ error: "Too much to sync at once." }, 413),
  }),
  requireDevice,
  async (c) => {
    const body = await c.req.json().catch(() => null);
    if (!isRecord(body) || !Array.isArray(body.events) || !Array.isArray(body.ambiguousIds)) {
      return c.json({ error: "Malformed events." }, 400);
    }
    if (body.events.length > MAX_EVENTS || body.ambiguousIds.length > MAX_EVENTS) {
      return c.json({ error: "Too many events." }, 400);
    }
    const events: CaloEvent[] = [];
    const ids = new Set<string>();
    for (const value of body.events) {
      const event = readEvent(value);
      // Two with the same id would make the upsert touch one row twice, which
      // Postgres refuses; parseCanvasFeed reports those as ambiguous instead.
      if (event === null || ids.has(event.id)) {
        return c.json({ error: "Malformed events." }, 400);
      }
      events.push(event);
      ids.add(event.id);
    }
    // Repeats here are harmless, so they're dropped rather than refused. An id
    // can't be both: sync keeps an ambiguous id's row as it is.
    const ambiguousIds = [...new Set(body.ambiguousIds)];
    if (!ambiguousIds.every((id) => isEventId(id) && !ids.has(id))) {
      return c.json({ error: "Malformed events." }, 400);
    }

    if (!isDate(body.start) || !isDate(body.end)) {
      return c.json({ error: "Malformed events." }, 400);
    }
    const window = { start: new Date(body.start), end: new Date(body.end) };
    if (!isFeedWindow(window, Date.now())) {
      return c.json(
        { error: "This computer's clock is wrong. Set the right date and time, then sync again." },
        400,
      );
    }

    // An empty list is taken at its word, like an empty feed on the server.
    // The extension sends nothing when Canvas fails, so empty means the feed is.
    const userId = c.get("userId");
    const { added, changed, deleted } = await recordSync(userId, "extension", () =>
      ingestFeedEvents(userId, { events, ambiguousIds }, window),
    );
    // Only counts: a device token can put a student's events in, but can't
    // read anything back out.
    return c.json({ added, changed, deleted });
  },
);

// Whether the extension could have sent this window. It's the span Canvas
// serves a feed for, around the extension's clock (see FEED_PAST_DAYS in
// sync.ts), so it can't be longer than that, and has to start within
// CLOCK_SKEW_MS of where the server's clock would start it. Sync deletes
// whatever is missing from inside the window, so without this a bad client
// could clear any span of a student's calendar, not just the one a feed covers.
function isFeedWindow({ start, end }: { start: Date; end: Date }, now: number): boolean {
  const span = end.getTime() - start.getTime();
  const expectedStart = now - FEED_PAST_DAYS * DAY_MS;
  return (
    span > 0 &&
    span <= (FEED_PAST_DAYS + FEED_FUTURE_DAYS) * DAY_MS &&
    Math.abs(start.getTime() - expectedStart) <= CLOCK_SKEW_MS
  );
}

// The event, rebuilt from exactly the fields a CaloEvent has, or null if any
// is missing or wrong. The link has to be on canvas.sfu.ca, as every real one
// is, so a leaked device token can't put links to anywhere else on a
// student's calendar.
function readEvent(value: unknown): CaloEvent | null {
  if (!isRecord(value)) {
    return null;
  }
  const { id, kind, title, course, url, start, end, allDay } = value;
  const valid =
    isEventId(id) &&
    (kind === "assignment" || kind === "event") &&
    id.startsWith(`${kind}-`) &&
    isText(title, MAX_TEXT) &&
    isText(course, MAX_TEXT) &&
    isText(url, MAX_URL) &&
    URL.parse(url)?.origin === CANVAS_ORIGIN &&
    isDate(start) &&
    // An assignment is a moment; an event has an end (see parseCanvasFeed).
    (kind === "event" ? isDate(end) : end === null) &&
    typeof allDay === "boolean";
  // `end` is a string or null by now; the ternary above just can't say so.
  return valid
    ? { id, kind, title, course, url, start, end: typeof end === "string" ? end : null, allDay }
    : null;
}

function isEventId(value: unknown): value is string {
  return typeof value === "string" && EVENT_ID.test(value);
}

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength;
}

// Arrays are objects too, and would pass as a record with numbered fields.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// A UTC timestamp Date can read. Anything else would reach the database as an
// invalid date and fail the insert, or mean a different time than it says.
function isDate(value: unknown): value is string {
  return typeof value === "string" && UTC_DATE.test(value) && !Number.isNaN(Date.parse(value));
}
