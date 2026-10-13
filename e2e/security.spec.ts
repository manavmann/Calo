import { expect, test } from "@playwright/test";
import { API, signIn } from "./calo.ts";

test("every response carries the security headers", async ({ request }) => {
  for (const path of ["/", "/api/me", "/f/unknown.ics"]) {
    const headers = (await request.get(API + path)).headers();
    expect(headers["content-security-policy"], path).toContain("default-src 'self'");
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["strict-transport-security"], path).toContain("max-age=");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["x-frame-options"], path).toBe("SAMEORIGIN");
    expect(headers["referrer-policy"], path).toBe("no-referrer");
  }
});

test("the app runs under its content security policy", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) violations.push(message.text());
  });
  await page.goto(API);
  await page.getByRole("link", { name: "Sign in with Google" }).waitFor();
  await signIn(page);
  for (const path of ["/", "/canvas", "/google", "/apple", "/notion"]) {
    await page.goto(API + path);
    await page.locator("main h1").waitFor();
  }
  expect(violations).toEqual([]);
});
