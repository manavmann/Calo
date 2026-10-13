import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dashboard, totals } from "./dashboard.ts";
import { db } from "./db.ts";
import { encrypt } from "./encryption.ts";
import { fakeNetwork, GOOGLE_TOKEN_URL } from "./fake-network.ts";
import { canvasConnections, syncedEvents, syncRuns, users } from "./schema.ts";
import { createSession, SESSION_COOKIE } from "./session.ts";
import { recordSync } from "./sync-run.ts";
import { toRow } from "./sync.ts";
import {
  assignment,
  connectCanvas,
  connectGoogle,
  googleConnectionRow,
  newUser,
} from "./test-fixtures.ts";

// Mounted where server.ts mounts it.
const app = new Hono().route("/api/dashboard", dashboard);

let network: ReturnType<typeof fakeNetwork>;
let userId: string;
let session: string;

beforeEach(async () => {
  network = fakeNetwork();
  userId = (await newUser()).id;
  session = `${SESSION_COOKIE}=${(await createSession(userId)).token}`;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function getDashboard() {
  const res = await app.request("/api/dashboard", { headers: { Cookie: session } });
  expect(res.status).toBe(200);
  return res.json() as Promise<Record<string, any>>;
}

function syncNow() {
  return app.request("/api/dashboard/sync", { method: "POST", headers: { Cookie: session } });
}

describe("/api/dashboard", () => {
  it("needs a signed-in student", async () => {
    expect((await app.request("/api/dashboard")).status).toBe(401);
    expect((await app.request("/api/dashboard/sync", { method: "POST" })).status).toBe(401);
  });

  it("shows a new student nothing connected and nothing synced", async () => {
    expect(await getDashboard()).toMatchObject({
      canvas: null,
      google: null,
      lastSync: null,
      eventCount: 0,
    });
  });

  it("shows the connections, the last sync and how many events are live", async () => {
    await connectCanvas(userId);
    await connectGoogle(userId, new Date());
    network.canvas.items = [assignment(1), assignment(2)];
    await syncNow();
    network.canvas.items = [assignment(1)];
    await syncNow();

    const shown = await getDashboard();
    expect(shown).toMatchObject({
      canvas: { method: "token" },
      google: { needsReconnect: true },
      lastSync: { added: 0, changed: 0, deleted: 1, error: null },
      eventCount: 1,
    });
    expect(Date.parse(shown.lastSync.finishedAt)).toBeLessThanOrEqual(Date.now());
  });

  // Live events only, and not personal ones (no course). Course names are
  // made unique, so these are the only rows with them.
  it("counts students, the courses of live events, and syncs, across everyone", async () => {
    const before = await totals();
    const [course1, course2, gone] = [randomUUID(), randomUUID(), randomUUID()];
    const event = (id: number, course: string) => ({
      id: `assignment-${id}`,
      kind: "assignment" as const,
      title: "A",
      course,
      url: "https://canvas.sfu.ca/",
      start: new Date().toISOString(),
      end: null,
      allDay: false,
    });
    // Synced first: with nothing on Canvas, a sync after would delete the rows below.
    await connectCanvas(userId);
    await syncNow();
    const other = (await newUser()).id;
    const [sample] = await db
      .insert(users)
      .values({ email: `${randomUUID()}@example.edu`, isSample: true })
      .returning();
    await db.insert(syncedEvents).values([
      toRow(userId, event(1, course1)),
      toRow(userId, event(2, course2)),
      toRow(other, event(1, course1)),
      toRow(other, event(3, "")),
      { ...toRow(other, event(4, gone)), deletedAt: new Date() },
      toRow(sample!.id, event(5, course1)),
    ]);

    // Samples count like any student, and are counted on their own too.
    expect(await totals()).toEqual({
      students: before.students + 2,
      sampleStudents: before.sampleStudents + 1,
      courses: before.courses + 2,
      syncs: before.syncs + 1,
    });
    expect((await getDashboard()).totals).toEqual(await totals());
  });
});

describe("Sync now", () => {
  it("asks the student to connect Canvas first", async () => {
    const res = await syncNow();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Connect Canvas first." });
  });

  it("pulls from Canvas, pushes to Google, and records the sync", async () => {
    await connectCanvas(userId);
    await connectGoogle(userId);
    network.canvas.items = [assignment(1), assignment(2)];

    const res = await syncNow();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ added: 2, changed: 0, deleted: 0, error: null });
    const { calendarId } = (await googleConnectionRow(userId))!;
    expect(network.google.liveEvents(calendarId!)).toEqual(["assignment-1", "assignment-2"]);
    expect(await db.select().from(syncRuns).where(eq(syncRuns.userId, userId))).toMatchObject([
      { source: "manual", added: 2, error: null },
    ]);
  });

  it("only pushes for a student whose events come from the extension", async () => {
    await db
      .insert(canvasConnections)
      .values({ userId, method: "extension", deviceTokenHash: randomUUID() });
    await connectGoogle(userId);
    const res = await syncNow();
    expect(await res.json()).toMatchObject({ added: 0, error: null });
    expect(network.requests.some(({ url }) => url.startsWith("https://canvas.sfu.ca/"))).toBe(
      false,
    );
    expect(await googleConnectionRow(userId)).toMatchObject({ calendarId: expect.any(String) });
  });

  it.each([
    { status: 401, error: "Canvas no longer accepts your access token. Connect Canvas again." },
    { status: 503, error: "Canvas returned an error. Try again later." },
  ])("records Canvas answering $status as a message the student can act on", async (c) => {
    await connectCanvas(userId);
    network.failNext(
      ({ url }) => url.startsWith("https://canvas.sfu.ca/"),
      new Response(null, { status: c.status }),
    );
    expect(await (await syncNow()).json()).toMatchObject({ added: 0, error: c.error });
    expect((await getDashboard()).lastSync).toMatchObject({ error: c.error });
  });

  it("tells a feed user when Canvas no longer knows their feed", async () => {
    await db
      .insert(canvasConnections)
      .values({
        userId,
        method: "feed",
        secret: encrypt("https://canvas.sfu.ca/feeds/calendars/user_abc.ics", userId),
      });
    network.failNext(
      ({ url }) => url.startsWith("https://canvas.sfu.ca/feeds/"),
      new Response(null, { status: 400 }),
    );
    expect(await (await syncNow()).json()).toMatchObject({
      error: "Canvas no longer recognizes your feed URL. Connect Canvas again.",
    });
  });

  it("records a Google error the same way, keeping what Canvas sent", async () => {
    await connectCanvas(userId);
    await connectGoogle(userId);
    network.canvas.items = [assignment(1)];
    network.failNext(
      ({ url }) => url.startsWith("https://www.googleapis.com/"),
      Response.json({ error: { errors: [{ reason: "backendError" }] } }, { status: 503 }),
    );
    expect(await (await syncNow()).json()).toMatchObject({
      added: 1,
      error: "Google returned an error. Try again later.",
    });
    expect((await getDashboard()).eventCount).toBe(1);
  });

  // Two pushes at once would each find no calendar yet and make one. The
  // first is held at Google mid-push while the second starts.
  it("runs two syncs for the same student one after the other", async () => {
    await connectGoogle(userId);
    const nothing = async () => ({ added: [], changed: [], deleted: [] });
    const release = network.holdNext(({ url }) => url === GOOGLE_TOKEN_URL);
    const first = recordSync(userId, "manual", nothing);
    await vi.waitFor(() => expect(network.googleRequests()).toHaveLength(1));
    const second = recordSync(userId, "extension", nothing);
    // Time for the second to run ahead, if it could.
    await new Promise((resolve) => setTimeout(resolve, 100));
    release();
    await Promise.all([first, second]);
    expect(network.google.calendars.size).toBe(1);
  });

  it("records a failure that isn't Canvas's or Google's, then lets it through", async () => {
    await connectCanvas(userId);
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
    expect((await syncNow()).status).toBe(500);
    expect(await db.select().from(syncRuns).where(eq(syncRuns.userId, userId))).toMatchObject([
      { error: "Something went wrong. Try again later." },
    ]);
  });
});
