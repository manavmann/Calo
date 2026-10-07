import { randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "./db.ts";
import { loginCodes } from "./schema.ts";
import { hashToken, startSession } from "./session.ts";

// Mounted at /api/login. Signs a browser in from a link that the local dev
// scripts (sample, dev:session) print, so a demo needs no Google account. Only
// something that can already write to the database can make a link, and that
// could make a session directly, so the route gives nothing extra away.
export const loginLink = new Hono();

// Long enough to copy the link out of a terminal and open it.
const LOGIN_CODE_TTL_MS = 10 * 60 * 1000;

/** A one-time link that signs in as the user, starting at `origin`. */
export async function createLoginLink(userId: string, origin: string): Promise<string> {
  // 256 random bits, stored only hashed, like a session token.
  const code = randomBytes(32).toString("base64url");
  await db.insert(loginCodes).values({
    codeHash: hashToken(code),
    userId,
    expiresAt: new Date(Date.now() + LOGIN_CODE_TTL_MS),
  });
  return `${origin}/api/login/${code}`;
}

// A GET that changes state, since it's opened as a link. Like /pair, deleting
// the code is what makes it single use.
loginLink.get("/:code", async (c) => {
  const [redeemed] = await db
    .delete(loginCodes)
    .where(
      and(
        eq(loginCodes.codeHash, hashToken(c.req.param("code"))),
        gt(loginCodes.expiresAt, new Date()),
      ),
    )
    .returning({ userId: loginCodes.userId });
  if (!redeemed) {
    return c.text("This sign-in link has expired or was already used. Make a new one.", 400);
  }
  await startSession(c, redeemed.userId);
  return c.redirect("/");
});
