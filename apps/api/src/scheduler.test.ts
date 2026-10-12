import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db.ts";
import { fakeNetwork } from "./fake-network.ts";
import { maskCredentials, runDueSyncs } from "./scheduler.ts";
import { canvasConnections, syncRuns } from "./schema.ts";
import { recordSync } from "./sync-run.ts";
import { assignment, connectCanvas, newUser, syncedRows } from "./test-fixtures.ts";

const HOUR_MS = 60 * 60 * 1000;

let network: ReturnType<typeof fakeNetwork>;

beforeEach(() => {
  network = fakeNetwork();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function runsOf(userId: string) {
  return db.select().from(syncRuns).where(eq(syncRuns.userId, userId));
}

describe("runDueSyncs", () => {
  it("syncs token and feed users who haven't synced in the last hour", async () => {
    const token = (await newUser()).id;
    const feed = (await newUser()).id;
    await connectCanvas(token);
    await connectCanvas(feed, "feed", "https://canvas.sfu.ca/feeds/calendars/user_abc.ics");
    network.canvas.items = [assignment(1)];

    const synced = await runDueSyncs();
    expect(synced).toEqual(expect.arrayContaining([token, feed]));
    expect(await runsOf(token)).toMatchObject([{ source: "scheduled", added: 1, error: null }]);
    expect((await syncedRows(token)).has("assignment-1")).toBe(true);
    expect(await runsOf(feed)).toMatchObject([{ source: "scheduled", error: null }]);
  });

  it("leaves a user who synced within the hour until the hour is up", async () => {
    const userId = (await newUser()).id;
    await connectCanvas(userId);
    await recordSync(userId, "manual", async () => ({ added: [], changed: [], deleted: [] }));

    expect(await runDueSyncs()).not.toContain(userId);
    expect(await runDueSyncs(Date.now() + HOUR_MS + 1000)).toContain(userId);
  });

  it("leaves out extension users, who sync from their browser, and users with no Canvas", async () => {
    const extension = (await newUser()).id;
    await db
      .insert(canvasConnections)
      .values({ userId: extension, method: "extension", deviceTokenHash: randomUUID() });
    const unconnected = (await newUser()).id;

    const synced = await runDueSyncs();
    expect(synced).not.toContain(extension);
    expect(synced).not.toContain(unconnected);
  });

  it("carries on past a user whose sync fails", async () => {
    const failing = (await newUser()).id;
    const next = (await newUser()).id;
    // A feed of its own, so the failure below can only be this user's.
    const feedPath = `/feeds/calendars/user_${randomUUID().replaceAll("-", "")}.ics`;
    await connectCanvas(failing, "feed", `https://canvas.sfu.ca${feedPath}`);
    await connectCanvas(next);
    network.failNext(({ url }) => url.endsWith(feedPath), new Response(null, { status: 400 }));

    const synced = await runDueSyncs();
    expect(synced).toEqual(expect.arrayContaining([failing, next]));
    expect(await runsOf(failing)).toMatchObject([
      { error: "Canvas no longer recognizes your feed URL. Connect Canvas again." },
    ]);
    expect(await runsOf(next)).toMatchObject([{ error: null }]);
  });
});

describe("failure logs", () => {
  it("give the message and stack of a sync that threw, with credentials masked", async () => {
    const userId = (await newUser()).id;
    const secret = randomUUID().replaceAll("-", "");
    const feedPath = `/feeds/calendars/user_${secret}.ics`;
    await connectCanvas(userId, "feed", `https://canvas.sfu.ca${feedPath}`);
    // A failure that isn't Canvas's, quoting the feed URL and a connection string.
    const fakeFetch = globalThis.fetch;
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
      input.endsWith(feedPath)
        ? Promise.reject(
            new TypeError(`fetch failed: https://canvas.sfu.ca${feedPath} via postgres://calo:hunter2@db:5432/calo`),
          )
        : fakeFetch(input, init),
    );
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});

    await runDueSyncs();
    const line = errors.mock.calls.map((call) => call.join(" ")).find((text) => text.includes(userId))!;
    errors.mockRestore();
    expect(line).toContain("TypeError: fetch failed");
    expect(line).toMatch(/\n\s+at /);
    expect(line).not.toContain(secret);
    expect(line).not.toContain("hunter2");
  });

  it("mask connection-string passwords, feed secrets and bearer tokens", () => {
    expect(
      maskCredentials(
        "postgres://user:pa55@host/db https://canvas.sfu.ca/feeds/calendars/user_AbC123.ics Bearer abc.def",
      ),
    ).toBe("postgres://user:***@host/db https://canvas.sfu.ca/feeds/calendars/user_***.ics Bearer ***");
  });
});
