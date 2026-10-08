import { readFileSync } from "node:fs";
import { parseCanvasFeed, type CaloEvent } from "@calo/core";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db.ts";
import { encrypt } from "./encryption.ts";
import { extension } from "./extension.ts";
import { canvasConnections, pairingCodes, syncRuns } from "./schema.ts";
import { createSession, hashToken, SESSION_COOKIE } from "./session.ts";
import { lockUser } from "./sync.ts";
import { fakeNetwork } from "./fake-network.ts";
import { connectGoogle, daysFromNow, googleConnectionRow, newUser, syncedRows } from "./test-fixtures.ts";

// Mounted where server.ts mounts it.
const app = new Hono().route("/api/extension", extension);

const DAY_MS = 24 * 60 * 60 * 1000;

afterEach(() => {
  vi.unstubAllGlobals();
});

let userId: string;
let email: string;
let session: string;

beforeEach(async () => {
  ({ id: userId, email } = await newUser());
  session = `${SESSION_COOKIE}=${(await createSession(userId)).token}`;
});

async function newPairingCode(cookie = session): Promise<string> {
  const res = await app.request("/api/extension/pairing-code", {
    method: "POST",
    headers: { Cookie: cookie },
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { code: string }).code;
}

function pair(code: unknown) {
  return app.request("/api/extension/pair", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
}

/** Pairs an extension with the student's account and returns its device token. */
async function pairDevice(): Promise<string> {
  const res = await pair(await newPairingCode());
  expect(res.status).toBe(200);
  return ((await res.json()) as { token: string }).token;
}

function ingest(token: string, body: unknown) {
  return app.request("/api/extension/ingest", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** The window the extension sends: what Canvas serves around its clock, `skewDays` off. */
function feedWindow(skewDays = 0) {
  const start = Date.now() - 30 * DAY_MS + skewDays * DAY_MS;
  return {
    start: new Date(start).toISOString(),
    end: new Date(start + (30 + 366) * DAY_MS).toISOString(),
  };
}

/** An assignment as parseCanvasFeed makes it, due `days` from now. */
function feedAssignment(id: number, days = 7): CaloEvent {
  return {
    id: `assignment-${id}`,
    kind: "assignment",
    title: `Assignment ${id}`,
    course: "CMPT 307 D200",
    url: `https://canvas.sfu.ca/courses/18618/assignments/${id}`,
    start: daysFromNow(days).toISOString().replace(".000", ""),
    end: null,
    allDay: false,
  };
}

function body(events: unknown[], ambiguousIds: unknown[] = [], window = feedWindow()) {
  return { ...window, events, ambiguousIds };
}

describe("pairing", () => {
  it("needs a signed-in student to make a code", async () => {
    const res = await app.request("/api/extension/pairing-code", { method: "POST" });
    expect(res.status).toBe(401);
  });

  it("trades a code for a device token, which becomes the student's Canvas connection", async () => {
    const res = await pair(await newPairingCode());
    expect(res.status).toBe(200);
    const { token, email: pairedEmail } = (await res.json()) as { token: string; email: string };
    // Shown in the extension, so the student can see whose account it's on.
    expect(pairedEmail).toBe(email);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const [row] = await db
      .select()
      .from(canvasConnections)
      .where(eq(canvasConnections.userId, userId));
    expect(row).toMatchObject({ method: "extension", secret: null });
    // Only the hash is stored.
    expect(row!.deviceTokenHash).toBe(hashToken(token));
  });

  it("takes a pasted code with whitespace around it", async () => {
    expect((await pair(`  ${await newPairingCode()}\n`)).status).toBe(200);
  });

  it("works once", async () => {
    const code = await newPairingCode();
    expect((await pair(code)).status).toBe(200);
    const again = await pair(code);
    expect(again.status).toBe(400);
    expect(await again.json()).toEqual({
      error: "This code doesn't work. Make a new one and paste it in.",
    });
  });

  it("refuses an expired code", async () => {
    const code = "an-expired-pairing-code";
    await db
      .insert(pairingCodes)
      .values({ userId, codeHash: hashToken(code), expiresAt: new Date(Date.now() - 1000) });
    expect((await pair(code)).status).toBe(400);
  });

  it("refuses a code once the student makes a newer one", async () => {
    const old = await newPairingCode();
    const current = await newPairingCode();
    expect((await pair(old)).status).toBe(400);
    expect((await pair(current)).status).toBe(200);
  });

  it.each([
    { name: "an unknown code", code: "never-made" },
    { name: "no code", code: undefined },
    { name: "a code that isn't a string", code: 12345 },
  ])("refuses $name", async ({ code }) => {
    expect((await pair(code)).status).toBe(400);
  });

  it("refuses a body that isn't JSON", async () => {
    const res = await app.request("/api/extension/pair", { method: "POST", body: "code=x" });
    expect(res.status).toBe(400);
  });
});

describe("CORS", () => {
  // What Chrome sends before the extension's first POST from its own origin.
  function preflight(path: string) {
    return app.request(path, {
      method: "OPTIONS",
      headers: {
        Origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    });
  }

  it.each(["/api/extension/pair", "/api/extension/ingest"])(
    "lets the extension's origin POST to %s with a bearer token",
    async (path) => {
      const res = await preflight(path);
      expect(res.status).toBe(204);
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
      expect(res.headers.get("access-control-allow-methods")).toBe("POST");
      expect(res.headers.get("access-control-allow-headers")).toBe("Authorization,Content-Type");
      // Never with credentials, so no other site's page can use a student's cookies here.
      expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    },
  );

  it("keeps the session-cookie route same-origin", async () => {
    const res = await preflight("/api/extension/pairing-code");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("device auth", () => {
  it.each([
    { name: "no Authorization header", header: undefined },
    { name: "an unknown token", header: "Bearer not-a-device-token" },
    { name: "another scheme", header: "Basic dXNlcjpwYXNz" },
    { name: "an empty bearer", header: "Bearer " },
  ])("refuses $name", async ({ header }) => {
    const res = await app.request("/api/extension/ingest", {
      method: "POST",
      headers: header ? { Authorization: header } : {},
      body: JSON.stringify(body([])),
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });

  it("refuses an extension's token once another is paired", async () => {
    const first = await pairDevice();
    const second = await pairDevice();
    expect((await ingest(first, body([]))).status).toBe(401);
    expect((await ingest(second, body([]))).status).toBe(200);
  });

  it("refuses the token once the student connects Canvas another way", async () => {
    const token = await pairDevice();
    // What canvas-connection.ts writes for an access token.
    await db
      .update(canvasConnections)
      .set({ method: "token", secret: encrypt("canvas-token", userId), deviceTokenHash: null })
      .where(eq(canvasConnections.userId, userId));
    expect((await ingest(token, body([]))).status).toBe(401);
  });
});

describe("ingest", () => {
  let token: string;

  beforeEach(async () => {
    token = await pairDevice();
  });

  it("stores the events, answers with counts only, and records the sync", async () => {
    const res = await ingest(token, body([feedAssignment(1), feedAssignment(2, 14)]));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ added: 2, changed: 0, deleted: 0 });
    expect(await db.select().from(syncRuns).where(eq(syncRuns.userId, userId))).toMatchObject([
      { source: "extension", added: 2, changed: 0, deleted: 0, error: null },
    ]);
    expect((await syncedRows(userId)).get("assignment-1")).toMatchObject({
      kind: "assignment",
      url: "https://canvas.sfu.ca/courses/18618/assignments/1",
      start: daysFromNow(7),
      end: null,
      deletedAt: null,
    });
  });

  it("pushes what it stored to Google Calendar", async () => {
    const network = fakeNetwork();
    await connectGoogle(userId);
    await ingest(token, body([feedAssignment(1), feedAssignment(2)]));
    const { calendarId } = (await googleConnectionRow(userId))!;
    expect(network.google.liveEvents(calendarId!)).toEqual(["assignment-1", "assignment-2"]);
  });

  it("deletes an event gone from the feed, but not one reported ambiguous", async () => {
    await ingest(token, body([feedAssignment(1), feedAssignment(2), feedAssignment(3)]));
    const res = await ingest(token, body([feedAssignment(1)], ["assignment-2"]));
    expect(await res.json()).toEqual({ added: 0, changed: 0, deleted: 1 });
    const rows = await syncedRows(userId);
    expect(rows.get("assignment-2")!.deletedAt).toBeNull();
    expect(rows.get("assignment-3")!.deletedAt).not.toBeNull();
  });

  // The point of the redesign: the extension runs the same parser on the
  // student's feed, and whatever it makes passes the server's checks.
  it("accepts exactly what parseCanvasFeed makes of a real Canvas feed", async () => {
    const fixture = new URL("../../../packages/core/fixtures/canvas-feed.ics", import.meta.url);
    const ics = readFileSync(fixture, "utf8");
    const { events, ambiguousIds } = parseCanvasFeed(ics);
    expect(events.length).toBeGreaterThan(0);
    const res = await ingest(token, body(events, ambiguousIds));
    expect(res.status).toBe(200);
    expect((await syncedRows(userId)).size).toBe(events.length);
  });

  it("drops repeated ambiguous ids rather than refusing them", async () => {
    const res = await ingest(token, body([feedAssignment(1)], ["event-9", "event-9"]));
    expect(res.status).toBe(200);
  });

  it("accepts a clock up to two days off", async () => {
    expect((await ingest(token, body([], [], feedWindow(1.9)))).status).toBe(200);
    expect((await ingest(token, body([], [], feedWindow(-1.9)))).status).toBe(200);
  });

  // A post that arrives while another sync for the student is applying waits
  // for it, so it diffs against that sync's rows rather than the ones before.
  it("waits for a sync of the same student that's already applying", async () => {
    let release!: () => void;
    let locked!: () => void;
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    const held = db.transaction(async (tx) => {
      await lockUser(tx, userId);
      locked();
      await new Promise<void>((resolve) => (release = resolve));
    });
    await isLocked;

    let done = false;
    const post = Promise.resolve(ingest(token, body([feedAssignment(1)]))).then((res) => {
      done = true;
      return res;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(done).toBe(false);

    release();
    await held;
    expect((await post).status).toBe(200);
  });

  const event: CaloEvent = {
    id: "event-76332",
    kind: "event",
    title: "Midterm",
    course: "CMPT 307 D200",
    url: "https://canvas.sfu.ca/calendar?event_id=76332",
    start: daysFromNow(3).toISOString(),
    end: daysFromNow(3.1).toISOString(),
    allDay: false,
  };
  const assignment = feedAssignment(1);

  it.each<{ name: string; body: unknown }>([
    { name: "a body that isn't JSON", body: "{not json" },
    { name: "an array for the body", body: [body([])] },
    { name: "a null body", body: null },
    { name: "no events", body: { ...feedWindow(), ambiguousIds: [] } },
    { name: "events that aren't an array", body: { ...body([]), events: { 0: assignment } } },
    { name: "no ambiguousIds", body: { ...feedWindow(), events: [] } },
    { name: "an event that's an array", body: body([[assignment]]) },
    { name: "an event that's null", body: body([null]) },
    { name: "an id with no kind", body: body([{ ...assignment, id: "1" }]) },
    { name: "an id with letters", body: body([{ ...assignment, id: "assignment-12a" }]) },
    { name: "an id of another kind", body: body([{ ...assignment, id: "event-1" }]) },
    { name: "a kind the feed doesn't have", body: body([{ ...assignment, id: "quiz-1", kind: "quiz" }]) },
    { name: "a title that isn't a string", body: body([{ ...assignment, title: 7 }]) },
    { name: "a title over 1000 characters", body: body([{ ...assignment, title: "x".repeat(1001) }]) },
    { name: "a course over 1000 characters", body: body([{ ...assignment, course: "x".repeat(1001) }]) },
    { name: "no course", body: body([{ ...assignment, course: undefined }]) },
    { name: "a link to another host", body: body([{ ...assignment, url: "https://evil.example/x" }]) },
    { name: "a link with canvas.sfu.ca as a username", body: body([{ ...assignment, url: "https://canvas.sfu.ca@evil.example/" }]) },
    { name: "a plain-http link", body: body([{ ...assignment, url: "http://canvas.sfu.ca/courses/1" }]) },
    { name: "a relative link", body: body([{ ...assignment, url: "/courses/1/assignments/1" }]) },
    { name: "a link over 2048 characters", body: body([{ ...assignment, url: `https://canvas.sfu.ca/${"x".repeat(2048)}` }]) },
    { name: "a start in local time", body: body([{ ...assignment, start: "2026-12-10T23:59:00" }]) },
    { name: "a start that isn't a date", body: body([{ ...assignment, start: "2026-13-45T00:00:00Z" }]) },
    { name: "a start as a number", body: body([{ ...assignment, start: Date.now() }]) },
    { name: "an assignment with an end", body: body([{ ...assignment, end: assignment.start }]) },
    { name: "an event with no end", body: body([{ ...event, end: null }]) },
    { name: "allDay as a string", body: body([{ ...assignment, allDay: "false" }]) },
    { name: "two events with the same id", body: body([assignment, { ...assignment, title: "Again" }]) },
    { name: "an ambiguous id that isn't an id", body: body([], ["assignment-"]) },
    { name: "an ambiguous id that isn't a string", body: body([], [42]) },
    { name: "an id that's both an event and ambiguous", body: body([assignment], [assignment.id]) },
    { name: "too many events", body: body(Array.from({ length: 2001 }, (_, i) => feedAssignment(i + 1))) },
    { name: "too many ambiguous ids", body: body([], Array.from({ length: 2001 }, (_, i) => `event-${i}`)) },
    { name: "no window", body: { events: [], ambiguousIds: [] } },
    { name: "a window in local time", body: body([], [], { start: "2026-11-09T00:00:00", end: "2027-12-10T00:00:00" }) },
    { name: "a clock three days fast", body: body([], [], feedWindow(3)) },
    { name: "a clock three days slow", body: body([], [], feedWindow(-3)) },
    { name: "a window longer than the feed's", body: body([], [], { ...feedWindow(), end: new Date(Date.now() + 400 * DAY_MS).toISOString() }) },
    { name: "a window that ends before it starts", body: body([], [], { start: feedWindow().start, end: feedWindow(-60).start }) },
  ])("refuses $name, and writes nothing", async ({ body: sent }) => {
    // Stored first, so a refused post that went ahead anyway would delete it.
    await ingest(token, body([event]));
    const res = await ingest(token, sent);
    expect(res.status).toBe(400);
    const rows = await syncedRows(userId);
    expect([...rows.keys()]).toEqual([event.id]);
    expect(rows.get(event.id)!.deletedAt).toBeNull();
  });

  it("refuses a body over 2 MB before reading it", async () => {
    const res = await ingest(token, body([{ ...assignment, title: "x".repeat(2 * 1024 * 1024) }]));
    expect(res.status).toBe(413);
  });
});
