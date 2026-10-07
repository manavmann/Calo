import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "./auth.ts";
import { db } from "./db.ts";
import { fakeNetwork, GOOGLE_TOKEN_URL } from "./fake-network.ts";
import { googleConnections, users } from "./schema.ts";
import { SESSION_COOKIE, validateSession } from "./session.ts";

// Mounted where server.ts mounts it.
const app = new Hono().route("/api/auth", auth);

let network: ReturnType<typeof fakeNetwork>;

beforeEach(() => {
  network = fakeNetwork();
  // A different Google account for every test, since each makes or finds a user by it.
  const id = crypto.randomUUID();
  network.google.account = { sub: `sub-${id}`, email: `${id}@sfu.ca`, email_verified: true };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// "Sign in with Google": Google's account chooser, and the cookie for the way back.
async function startSignIn() {
  const res = await app.request("/api/auth/google");
  expect(res.status).toBe(302);
  const consentUrl = new URL(res.headers.get("location")!);
  return {
    consentUrl,
    state: consentUrl.searchParams.get("state")!,
    setCookie: res.headers.get("set-cookie")!,
    oauthCookie: res.headers.get("set-cookie")!.split(";")[0]!,
  };
}

function callback(query: Record<string, string>, oauthCookie?: string) {
  return app.request(`/api/auth/google/callback?${new URLSearchParams(query)}`, {
    headers: oauthCookie ? { Cookie: oauthCookie } : {},
  });
}

async function signIn() {
  const { state, oauthCookie } = await startSignIn();
  return callback({ state, code: "auth-code" }, oauthCookie);
}

/** The user the response signed the browser in as, if any. */
async function signedInAs(res: Response) {
  const token = res.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`))
    ?.split(";")[0]!
    .slice(SESSION_COOKIE.length + 1);
  return token ? validateSession(token) : null;
}

describe("Sign in with Google", () => {
  it("asks Google for the account's email only, with state and PKCE in a cookie for the way back", async () => {
    const { consentUrl, setCookie } = await startSignIn();
    expect(consentUrl.origin + consentUrl.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(consentUrl.searchParams.get("scope")).toBe("openid email");
    expect(consentUrl.searchParams.get("redirect_uri")).toBe(
      "http://localhost:5173/api/auth/google/callback",
    );
    expect(consentUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(setCookie).toMatch(
      /^calo_signin_oauth=[\w-]+\.[\w-]+; Max-Age=600; Path=\/api\/auth\/google\/callback; HttpOnly; Secure; SameSite=Lax/,
    );
  });

  it("makes a new user for a new Google account and signs the browser in", async () => {
    const res = await signIn();
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");
    const user = await signedInAs(res);
    expect(user).toMatchObject({
      email: network.google.account.email,
      googleSub: network.google.account.sub,
    });
    // Signing in only reads who the student is: no calendar access, no
    // refresh token kept, nothing asked of Google but the code exchange.
    expect(network.googleRequests().map(({ url }) => url)).toEqual([GOOGLE_TOKEN_URL]);
    expect(
      await db.select().from(googleConnections).where(eq(googleConnections.userId, user!.id)),
    ).toEqual([]);
  });

  it("signs the same account in as the same user, following a change of email", async () => {
    const first = await signedInAs(await signIn());
    network.google.account.email = `renamed-${network.google.account.email}`;
    const second = await signedInAs(await signIn());
    expect(second!.id).toBe(first!.id);
    expect(second!.email).toBe(network.google.account.email);
  });

  it("links a user the dev scripts made with the same email", async () => {
    const [existing] = await db
      .insert(users)
      .values({ email: network.google.account.email })
      .returning();
    expect((await signedInAs(await signIn()))!.id).toBe(existing!.id);
    const [row] = await db.select().from(users).where(eq(users.id, existing!.id));
    expect(row!.googleSub).toBe(network.google.account.sub);
  });

  it("refuses an email Google hasn't verified, and makes no user", async () => {
    network.google.account.email_verified = false;
    const res = await signIn();
    expect(res.headers.get("location")).toBe("/?error=unverified");
    expect(await signedInAs(res)).toBeNull();
    expect(
      await db.select().from(users).where(eq(users.email, network.google.account.email)),
    ).toEqual([]);
  });

  it.each([
    { name: "a state that isn't this browser's", cookie: true, state: "attacker-state" },
    { name: "no cookie from the start of sign-in", cookie: false, state: undefined },
  ])("refuses $name, without asking Google", async ({ cookie, state }) => {
    const started = await startSignIn();
    const res = await callback(
      { state: state ?? started.state, code: "attacker-code" },
      cookie ? started.oauthCookie : undefined,
    );
    expect(res.headers.get("location")).toBe("/?error=expired");
    expect(await signedInAs(res)).toBeNull();
    expect(network.googleRequests()).toEqual([]);
  });

  it("goes back to sign-in when the student cancels at Google", async () => {
    const { state, oauthCookie } = await startSignIn();
    const res = await callback({ state, error: "access_denied" }, oauthCookie);
    expect(res.headers.get("location")).toBe("/?error=cancelled");
    expect(network.googleRequests()).toEqual([]);
  });

  it("goes back to sign-in when Google refuses the code", async () => {
    network.failNext(
      ({ url }) => url === GOOGLE_TOKEN_URL,
      Response.json({ error: "invalid_grant" }, { status: 400 }),
    );
    const res = await signIn();
    expect(res.headers.get("location")).toBe("/?error=google");
    expect(await signedInAs(res)).toBeNull();
  });

  // Once used, the cookie is gone, so the same callback URL can't be replayed.
  it("clears the cookie on the way back", async () => {
    const res = await signIn();
    expect(
      res.headers.getSetCookie().find((cookie) => cookie.startsWith("calo_signin_oauth=")),
    ).toMatch(/^calo_signin_oauth=; Max-Age=0/);
  });
});
