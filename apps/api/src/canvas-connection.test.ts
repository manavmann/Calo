import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasConnection } from "./canvas-connection.ts";
import { db } from "./db.ts";
import { decrypt } from "./encryption.ts";
import { fakeNetwork } from "./fake-network.ts";
import { canvasConnections } from "./schema.ts";
import { createSession, SESSION_COOKIE } from "./session.ts";
import { newUser } from "./test-fixtures.ts";

// Mounted where server.ts mounts it.
const app = new Hono().route("/api/canvas/connection", canvasConnection);

const FEED = "https://canvas.sfu.ca/feeds/calendars/user_AbC123xyz.ics";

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

function put(path: "token" | "feed", body: unknown) {
  return app.request(`/api/canvas/connection/${path}`, {
    method: "PUT",
    headers: { Cookie: session, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function status() {
  const res = await app.request("/api/canvas/connection", { headers: { Cookie: session } });
  return res.json();
}

async function row() {
  const [found] = await db
    .select()
    .from(canvasConnections)
    .where(eq(canvasConnections.userId, userId));
  return found;
}

describe("/api/canvas/connection", () => {
  it("needs a signed-in student", async () => {
    expect((await app.request("/api/canvas/connection")).status).toBe(401);
  });

  it("starts out not connected", async () => {
    expect(await status()).toEqual({ connected: false });
  });

  it("checks an access token with Canvas, stores it only encrypted, and never shows it again", async () => {
    const res = await put("token", { token: "  7~secretCanvasToken  " });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain("secretCanvasToken");
    expect(JSON.parse(body)).toMatchObject({ connected: true, method: "token" });

    expect(network.requests.map(({ url }) => url)).toEqual(["https://canvas.sfu.ca/api/v1/users/self"]);
    const stored = (await row())!;
    expect(stored.secret).not.toContain("secretCanvasToken");
    expect(decrypt(stored.secret!, userId)).toBe("7~secretCanvasToken");
    expect(JSON.stringify(await status())).not.toContain("secret");
  });

  it.each([
    { name: "a token with a space in it", token: "two words" },
    { name: "a token with a newline", token: "abc\ndef" },
    { name: "an empty token", token: "" },
    { name: "a token that isn't a string", token: 12345 },
  ])("refuses $name without sending it to Canvas", async ({ token }) => {
    expect((await put("token", { token })).status).toBe(400);
    expect(network.requests).toEqual([]);
    expect(await row()).toBeUndefined();
  });

  it.each([
    { canvas: 401, status: 400, error: "Canvas didn't accept this token." },
    { canvas: 503, status: 502, error: "Canvas returned an error. Try again later." },
  ])("answers $status when Canvas answers $canvas, and saves nothing", async (c) => {
    network.failNext(() => true, new Response(null, { status: c.canvas }));
    const res = await put("token", { token: "7~token" });
    expect(res.status).toBe(c.status);
    expect(await res.json()).toEqual({ error: c.error });
    expect(await row()).toBeUndefined();
  });

  it("checks a feed URL can be read, and stores it encrypted without its query", async () => {
    network.canvas.feed = readFileSync(
      new URL("../../../packages/core/fixtures/canvas-feed.ics", import.meta.url),
      "utf8",
    );
    const res = await put("feed", { url: `${FEED}?ignored=1#and-this` });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ connected: true, method: "feed" });
    expect(decrypt((await row())!.secret!, userId)).toBe(FEED);
  });

  it.each([
    { name: "another host", url: "https://evil.example/feeds/calendars/user_abc.ics" },
    { name: "canvas.sfu.ca as a username", url: "https://canvas.sfu.ca@evil.example/feeds/calendars/user_abc.ics" },
    { name: "plain http", url: "http://canvas.sfu.ca/feeds/calendars/user_abc.ics" },
    { name: "a course's feed", url: "https://canvas.sfu.ca/feeds/calendars/course_abc.ics" },
    { name: "not a URL", url: "feed please" },
  ])("refuses a feed URL on $name without fetching it", async ({ url }) => {
    const res = await put("feed", { url });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "That isn't a canvas.sfu.ca calendar feed URL." });
    expect(network.requests).toEqual([]);
  });

  it.each([
    { canvas: 400, status: 400, error: "Canvas doesn't recognize this feed URL." },
    { canvas: 500, status: 502, error: "Canvas returned an error. Try again later." },
  ])("answers $status when Canvas answers the feed with $canvas", async (c) => {
    network.failNext(() => true, new Response(null, { status: c.canvas }));
    const res = await put("feed", { url: FEED });
    expect(res.status).toBe(c.status);
    expect(await res.json()).toEqual({ error: c.error });
    expect(await row()).toBeUndefined();
  });

  it("doesn't save a feed that sync couldn't read", async () => {
    network.canvas.feed = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:event-assignment-1\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
    expect((await put("feed", { url: FEED })).status).toBe(500);
    expect(await row()).toBeUndefined();
  });

  it("replaces a paired extension, whose device token stops working", async () => {
    await db
      .insert(canvasConnections)
      .values({ userId, method: "extension", deviceTokenHash: "hash-of-device-token" });
    expect((await put("token", { token: "7~token" })).status).toBe(200);
    expect(await row()).toMatchObject({ method: "token", deviceTokenHash: null });
  });

  it("disconnects", async () => {
    await put("token", { token: "7~token" });
    const res = await app.request("/api/canvas/connection", {
      method: "DELETE",
      headers: { Cookie: session },
    });
    expect(res.status).toBe(204);
    expect(await status()).toEqual({ connected: false });
  });

  it("refuses a body that isn't JSON", async () => {
    const res = await app.request("/api/canvas/connection/token", {
      method: "PUT",
      headers: { Cookie: session },
      body: "token=abc",
    });
    expect(res.status).toBe(400);
  });
});
