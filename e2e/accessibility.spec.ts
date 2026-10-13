import { expect, test, type Page } from "@playwright/test";
import { API, axeViolations, signIn } from "./calo.ts";

// The web app's sign-in, Google, Canvas and sync screens in each of their
// states, checked with axe for WCAG 2.2 AA (see docs/accessibility.md). States
// the API can't easily be put in (loading, server errors, a dead Google token)
// come from holding or answering its requests here.

async function check(page: Page, state: string) {
  expect(await axeViolations(page), state).toEqual([]);
}

test("sign-in", async ({ page }) => {
  await page.goto(API);
  await page.getByRole("link", { name: "Sign in with Google" }).waitFor();
  await check(page, "sign-in: signed out");
  await page.goto(`${API}/?error=cancelled`);
  await page.getByText("You weren't signed in.").waitFor();
  await check(page, "sign-in: error");
});

test("dashboard", async ({ page }) => {
  await signIn(page);
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  await check(page, "dashboard: never synced, no Canvas");

  // Loading: the dashboard's data held back.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/dashboard", async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await page.getByText("Loading…").waitFor();
  await check(page, "dashboard: loading");
  release();
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  await page.unroute("**/api/dashboard");

  // Synced: pair an extension through the API and post one event.
  const { code } = await (await page.request.post(`${API}/api/extension/pairing-code`)).json();
  const { token } = await (await page.request.post(`${API}/api/extension/pair`, { data: { code } })).json();
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  await page.request.post(`${API}/api/extension/ingest`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      start: new Date(now - 30 * day).toISOString(),
      end: new Date(now + 366 * day).toISOString(),
      events: [
        {
          id: "assignment-1",
          kind: "assignment",
          title: "Assignment 1",
          course: "CMPT 225 D100",
          url: "https://canvas.sfu.ca/courses/1/assignments/1",
          start: new Date(now + 3 * day).toISOString(),
          end: null,
          allDay: false,
        },
      ],
      ambiguousIds: [],
    },
  });
  await page.reload();
  await page.getByText("1 added").waitFor();
  await check(page, "dashboard: synced");

  // Syncing, then a failed sync.
  let releaseSync!: () => void;
  const syncHeld = new Promise<void>((resolve) => (releaseSync = resolve));
  await page.route("**/api/dashboard/sync", async (route) => {
    await syncHeld;
    await route.fulfill({ status: 502, json: { error: "Canvas returned an error. Try again later." } });
  });
  await page.getByRole("button", { name: "Sync now" }).click();
  await page.getByText("Syncing…").waitFor();
  await check(page, "dashboard: syncing");
  releaseSync();
  await page.getByText("Canvas returned an error. Try again later.").waitFor();
  await check(page, "dashboard: sync failed");

  // The dashboard's own request failing.
  await page.route("**/api/dashboard", (route) =>
    route.fulfill({ status: 500, json: { error: "Something went wrong. Try again." } }),
  );
  await page.reload();
  await page.getByText("Something went wrong. Try again.").waitFor();
  await check(page, "dashboard: error");
});

test("Canvas", async ({ page }) => {
  await signIn(page);
  await page.goto(`${API}/canvas`);
  await page.getByText("Not connected.").waitFor();
  await check(page, "canvas: not connected");

  await page.getByRole("button", { name: "Make a pairing code" }).click();
  await page.getByText("It works once").waitFor();
  await check(page, "canvas: pairing code");

  // Canvas refusing the token, without asking the real Canvas.
  await page.route("**/api/canvas/connection/token", (route) =>
    route.fulfill({ status: 400, json: { error: "Canvas didn't accept this token." } }),
  );
  await page.getByLabel("Canvas access token").fill("not-a-token");
  await page.getByRole("button", { name: "Connect" }).first().click();
  await page.getByText("Canvas didn't accept this token.").waitFor();
  await check(page, "canvas: token refused");

  const { code } = await (await page.request.post(`${API}/api/extension/pairing-code`)).json();
  await page.request.post(`${API}/api/extension/pair`, { data: { code } });
  await page.reload();
  await page.getByText("Connected with the browser extension").waitFor();
  await check(page, "canvas: connected");
});

test("Google Calendar", async ({ page }) => {
  await signIn(page);
  await page.goto(`${API}/google`);
  await page.getByRole("link", { name: "Connect Google Calendar" }).waitFor();
  await check(page, "google: not connected");

  await page.goto(`${API}/google?error=permission`);
  await page.getByText("Calo needs permission").waitFor();
  await check(page, "google: callback error");

  await page.route("**/api/google", (route) =>
    route.fulfill({ json: { connected: true, needsReconnect: false, connectedAt: new Date().toISOString() } }),
  );
  await page.goto(`${API}/google?connected`);
  await page.getByText("Google Calendar connected.").waitFor();
  await check(page, "google: connected");

  await page.route("**/api/google", (route) =>
    route.fulfill({ json: { connected: true, needsReconnect: true, connectedAt: new Date().toISOString() } }),
  );
  await page.goto(`${API}/google`);
  await page.getByRole("link", { name: "Reconnect" }).waitFor();
  await check(page, "google: needs reconnect");
});

test("privacy policy, signed out and in", async ({ page }) => {
  await page.goto(`${API}/privacy`);
  await page.getByRole("heading", { name: "Privacy policy" }).waitFor();
  await expect(page).toHaveTitle("Privacy policy · Calo");
  await check(page, "privacy: signed out");
  await signIn(page);
  await page.getByRole("link", { name: "Privacy policy" }).click();
  await page.getByRole("heading", { name: "What the extension sends to Calo" }).waitFor();
  await check(page, "privacy: signed in");
});

test("Apple and Notion", async ({ page }) => {
  await signIn(page);
  await page.goto(`${API}/apple`);
  await page.getByRole("button", { name: "Make my feed URL" }).click();
  await page.getByRole("button", { name: "Copy URL" }).waitFor();
  await check(page, "apple: feed URL");
  await page.goto(`${API}/notion`);
  await page.getByText("Show Calo in Notion Calendar").waitFor();
  await check(page, "notion: Google not connected");
});

// What axe can't see: the fixes from the manual audit.
test("page changes move focus to the new heading and retitle the page", async ({ page }) => {
  await signIn(page);
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  await expect(page).toHaveTitle("Dashboard · Calo");
  await page.getByRole("link", { name: "Canvas", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Canvas" })).toBeFocused();
  await expect(page).toHaveTitle("Canvas · Calo");
  await expect(page.getByRole("link", { name: "Canvas", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("Sync now keeps focus while busy, and the result is in a live region", async ({ page }) => {
  await signIn(page);
  const { code } = await (await page.request.post(`${API}/api/extension/pairing-code`)).json();
  await page.request.post(`${API}/api/extension/pair`, { data: { code } });
  await page.goto(API);
  const syncNow = page.getByRole("button", { name: "Sync now" });
  await syncNow.focus();
  await page.keyboard.press("Enter");
  await expect(syncNow).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Last synced" })).toBeVisible();
});

test("fits a 320px-wide screen without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await signIn(page);
  for (const path of ["/", "/canvas", "/google", "/apple", "/notion"]) {
    await page.goto(API + path);
    await page.locator("main h1").waitFor();
    const overflowing = await page.evaluate(() =>
      [...document.querySelectorAll("body *")].some(
        (el) => el.getBoundingClientRect().right > document.documentElement.clientWidth,
      ),
    );
    expect(overflowing, path).toBe(false);
  }
});
