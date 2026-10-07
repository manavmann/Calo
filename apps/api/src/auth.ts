import { exchangeGoogleSignInCode, googleSignInUrl, GoogleError } from "@calo/core";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "./db.ts";
import { googleSignInClient } from "./google-client.ts";
import { finishOAuth, startOAuth } from "./oauth-state.ts";
import { users } from "./schema.ts";
import { startSession } from "./session.ts";

// Mounted at /api/auth. Sign in with Google: a round trip like connecting
// Google Calendar, but asking only for the account's email (openid email), and
// keeping nothing from Google but its account id and that email. Calendar
// access is a separate grant the student gives later, from the Google page.
// Errors go back to the sign-in page as ?error= codes it explains.
export const auth = new Hono();

const OAUTH_COOKIE = "calo_signin_oauth";
const CALLBACK_PATH = "/api/auth/google/callback";

auth.get("/google", (c) => {
  const { state, challenge } = startOAuth(c, OAUTH_COOKIE, CALLBACK_PATH);
  return c.redirect(googleSignInUrl(googleSignInClient, state, challenge));
});

auth.get("/google/callback", async (c) => {
  const verifier = finishOAuth(c, OAUTH_COOKIE, CALLBACK_PATH);
  if (!verifier) {
    return c.redirect("/?error=expired");
  }
  const code = c.req.query("code");
  if (!code) {
    return c.redirect("/?error=cancelled");
  }

  let account;
  try {
    account = await exchangeGoogleSignInCode(googleSignInClient, code, verifier);
  } catch (err) {
    if (!(err instanceof GoogleError)) throw err;
    return c.redirect("/?error=google");
  }
  // An unverified email could belong to someone else, and sign-in links an
  // account to an existing user by email.
  if (!account.emailVerified) {
    return c.redirect("/?error=unverified");
  }

  await startSession(c, await findOrCreateUser(account.sub, account.email));
  return c.redirect("/");
});

// The user with this Google account, or else with its (verified) email, as
// when the dev scripts made the user first; or a new one.
async function findOrCreateUser(googleSub: string, email: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [bySub] = await tx.select().from(users).where(eq(users.googleSub, googleSub));
    if (bySub) {
      if (bySub.email !== email) {
        await tx.update(users).set({ email }).where(eq(users.id, bySub.id));
      }
      return bySub.id;
    }
    const [linked] = await tx
      .update(users)
      .set({ googleSub })
      .where(eq(users.email, email))
      .returning({ id: users.id });
    if (linked) {
      return linked.id;
    }
    const [created] = await tx.insert(users).values({ email, googleSub }).returning({ id: users.id });
    return created!.id;
  });
}
