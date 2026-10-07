import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { db } from "./db.ts";
import { createLoginLink, loginLink } from "./login-link.ts";
import { loginCodes } from "./schema.ts";
import { hashToken, SESSION_COOKIE, validateSession } from "./session.ts";
import { newUser } from "./test-fixtures.ts";

// Mounted where server.ts mounts it.
const app = new Hono().route("/api/login", loginLink);

function open(link: string) {
  return app.request(new URL(link).pathname);
}

/** The session token in a response's Set-Cookie, if it set one. */
function sessionToken(res: Response): string | undefined {
  return res.headers.get("set-cookie")?.match(new RegExp(`^${SESSION_COOKIE}=([^;]+)`))?.[1];
}

describe("sign-in links", () => {
  it("sign the browser in as the user and go to the app", async () => {
    const user = await newUser();
    const res = await open(await createLoginLink(user.id, "http://localhost:5173"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    expect((await validateSession(sessionToken(res)!))?.id).toBe(user.id);
  });

  it("work only once", async () => {
    const link = await createLoginLink((await newUser()).id, "http://localhost:5173");
    expect((await open(link)).status).toBe(302);
    const again = await open(link);
    expect(again.status).toBe(400);
    expect(sessionToken(again)).toBeUndefined();
  });

  it("stop working once expired", async () => {
    const user = await newUser();
    const code = "expired-code";
    await db.insert(loginCodes).values({
      codeHash: hashToken(code),
      userId: user.id,
      expiresAt: new Date(Date.now() - 1000),
    });
    expect((await app.request(`/api/login/${code}`)).status).toBe(400);
  });

  it("refuse a code that was never made", async () => {
    expect((await app.request("/api/login/made-up")).status).toBe(400);
  });
});
