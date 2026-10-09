import { execFileSync } from "node:child_process";
import { chromium, expect, test, type BrowserContext, type Page, type Worker } from "@playwright/test";
import { axeViolations } from "./calo.ts";
import { API, API_ENV, CANVAS } from "./env.ts";
import { feedItem, startFakeCanvas } from "./fake-canvas.ts";

// The extension, loaded unpacked into Chromium, pairing with a real Calo API
// and syncing from a fake Canvas. One student's story, step by step, so the
// tests share state and run in order.
test.describe.configure({ mode: "serial" });

let canvas: Awaited<ReturnType<typeof startFakeCanvas>>;
let context: BrowserContext;
let worker: Worker;
let calo: Page;
let popup: Page;
/** Every request the extension made to Calo, with its headers and body. */
const toCalo: { method: string; url: string; headers: Record<string, string>; body: string }[] = [];
const email = `e2e-${Date.now()}@sfu.ca`;

test.beforeAll(async () => {
  canvas = await startFakeCanvas();
  canvas.items = [
    feedItem("event-assignment-101", "Assignment 1", 3),
    feedItem("event-assignment-102", "Assignment 2", 10),
    feedItem("event-assignment-103", "Lab 3", 17),
  ];
  const dir = process.env.EXTENSION_DIR!;
  context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  context.on("request", async (request) => {
    if (request.url().startsWith(API) && request.serviceWorker()) {
      toCalo.push({
        method: request.method(),
        url: request.url(),
        headers: await request.allHeaders(),
        body: request.postData() ?? "",
      });
    }
  });

  // The student signs in to Calo (with the dev script's link, standing in for
  // Google) and opens the extension's popup in a tab.
  const output = execFileSync(process.execPath, ["apps/api/scripts/dev-session.ts", email], {
    env: { ...process.env, ...API_ENV },
  }).toString();
  calo = await context.newPage();
  await calo.goto(output.match(/http\S+/)![0]);
  popup = await context.newPage();
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
});

test.afterAll(async () => {
  await context?.close();
  await canvas?.close();
});

async function pairingCode(): Promise<string> {
  const res = await calo.request.post(`${API}/api/extension/pairing-code`);
  expect(res.ok()).toBe(true);
  return (await res.json()).code;
}

async function dashboard() {
  return (await calo.request.get(`${API}/api/dashboard`)).json();
}

let code: string;

test("won't pair until the student is signed in to Canvas, and keeps the code unused", async () => {
  code = await pairingCode();
  await popup.getByLabel("Pairing code").waitFor();
  expect(await axeViolations(popup)).toEqual([]);
  await popup.getByLabel("Pairing code").fill(code);
  await popup.getByRole("button", { name: "Pair" }).click();
  await expect(popup.locator("#message")).toHaveText(
    "Sign in to 127.0.0.1 in this browser, then try again.",
  );
  expect(await axeViolations(popup)).toEqual([]);
  // Nothing reached Calo, so the code still works.
  expect(toCalo).toEqual([]);
});

test("pairs with the code, finds the feed with the Canvas session, and syncs", async () => {
  await context.addCookies([{ name: "canvas_session", value: "signed-in", url: CANVAS }]);
  await popup.getByRole("button", { name: "Pair" }).click();

  await expect(popup.locator("#email")).toHaveText(email);
  await expect(popup.locator("#last-sync")).toContainText("3 added, 0 updated, 0 removed");
  // The pairing form is gone, so focus moves to what replaced it.
  await expect(popup.getByRole("button", { name: "Sync now" })).toBeFocused();
  expect(await axeViolations(popup)).toEqual([]);
  expect(await dashboard()).toMatchObject({
    canvas: { method: "extension" },
    eventCount: 3,
    lastSync: { added: 3, error: null },
  });
});

test("sends Canvas's cookies only to find the feed, and neither them nor the feed URL to Calo", async () => {
  const profile = canvas.requests.filter(({ path }) => path === "/api/v1/users/self/profile");
  const feed = canvas.requests.filter(({ path }) => path.startsWith("/feeds/"));
  expect(profile.at(-1)!.cookie).toContain("canvas_session=signed-in");
  expect(feed.length).toBeGreaterThan(0);
  expect(feed.every(({ cookie }) => cookie === undefined)).toBe(true);

  // Each POST after a CORS preflight: the extension has no host permission for
  // Calo, so these are ordinary cross-origin requests.
  expect(toCalo.map(({ method, url }) => `${method} ${new URL(url).pathname}`)).toEqual([
    "OPTIONS /api/extension/pair",
    "POST /api/extension/pair",
    "OPTIONS /api/extension/ingest",
    "POST /api/extension/ingest",
  ]);
  for (const request of toCalo) {
    expect(request.body).not.toContain(canvas.feedToken);
    expect(request.headers.cookie).toBeUndefined();
  }
  const ingest = JSON.parse(toCalo[3]!.body);
  expect(ingest.events.map((event: { id: string }) => event.id)).toEqual([
    "assignment-101",
    "assignment-102",
    "assignment-103",
  ]);
});

test("schedules an hourly sync", async () => {
  const alarm = await worker.evaluate(() => chrome.alarms.get("sync"));
  expect(alarm).toMatchObject({ name: "sync", periodInMinutes: 60 });
});

test("Sync now removes what's gone from the feed", async () => {
  canvas.items = canvas.items.slice(0, 2);
  await popup.getByRole("button", { name: "Sync now" }).click();
  await expect(popup.locator("#last-sync")).toContainText("0 added, 0 updated, 1 removed");
  expect((await dashboard()).eventCount).toBe(2);
});

test("finds the feed again when the student resets its URL in Canvas", async () => {
  canvas.feedToken = "ResetFeed456";
  await popup.getByRole("button", { name: "Sync now" }).click();
  await expect(popup.locator("#last-sync")).toContainText("0 added, 0 updated, 0 removed");
  await expect(popup.locator("#message")).toHaveText("");
  const stored = await worker.evaluate(() => chrome.storage.local.get("feedUrl"));
  expect(stored.feedUrl).toBe(canvas.feedUrl());
});

test("unpairs when the student pairs another extension", async () => {
  const res = await calo.request.post(`${API}/api/extension/pair`, {
    data: { code: await pairingCode() },
  });
  expect(res.ok()).toBe(true);

  await popup.getByRole("button", { name: "Sync now" }).click();
  await expect(popup.locator("#message")).toHaveText(
    "This extension is no longer paired. Make a new code on Calo's Canvas page.",
  );
  await expect(popup.getByLabel("Pairing code")).toBeVisible();
  await expect(popup.getByLabel("Pairing code")).toBeFocused();
  expect(await axeViolations(popup)).toEqual([]);
  // Nothing of the student's is left in the browser but that message.
  expect(await worker.evaluate(() => chrome.storage.local.get())).toEqual({
    lastSync: expect.objectContaining({ error: expect.any(String) }),
  });
});
