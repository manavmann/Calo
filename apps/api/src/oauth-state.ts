import { createHash, randomBytes } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

// The state and PKCE verifier of a round trip through Google, kept in a
// cookie from the redirect to Google until Google sends the browser back.
// Calendar connect (google-connection.ts) and sign-in (auth.ts) each use their
// own cookie, scoped to their own callback path.

function cookieOptions(callbackPath: string) {
  // Lax, like the session cookie, since coming back from Google is a
  // navigation from another site: a Strict cookie wouldn't be sent with it.
  return { path: callbackPath, httpOnly: true, secure: true, sameSite: "Lax", maxAge: 10 * 60 } as const;
}

/** Starts a round trip: sets the cookie and returns what goes in Google's URL. */
export function startOAuth(c: Context, cookie: string, callbackPath: string) {
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  // "." can't appear in base64url, so it can't be confused for part of either.
  setCookie(c, cookie, `${state}.${verifier}`, cookieOptions(callbackPath));
  return { state, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

/**
 * Ends a round trip: clears the cookie, and returns the PKCE verifier if the
 * state Google sent back is the one this browser started with, or null.
 *
 * The state check stops a link to the callback carrying an attacker's own
 * code, which would sign the student in as, or connect their calendar to, the
 * attacker's account. The verifier covers the reverse: a code stolen from the
 * student is useless without the verifier from the student's cookie.
 */
export function finishOAuth(c: Context, cookie: string, callbackPath: string): string | null {
  const [state, verifier] = getCookie(c, cookie)?.split(".") ?? [];
  deleteCookie(c, cookie, cookieOptions(callbackPath));
  return state && verifier && c.req.query("state") === state ? verifier : null;
}
