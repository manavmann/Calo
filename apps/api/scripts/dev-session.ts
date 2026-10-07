// Signs in as any email without Google, for local development:
//   pnpm --filter @calo/api dev:session you@sfu.ca
import { db } from "../src/db.ts";
import { createLoginLink } from "../src/login-link.ts";
import { users } from "../src/schema.ts";
import { APP_ORIGIN, assertLocalDatabase } from "./local-database.ts";

assertLocalDatabase();

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: pnpm --filter @calo/api dev:session you@sfu.ca");
  process.exit(1);
}

// "do update" rather than "do nothing", because only an updated row comes back
// from returning(); with "do nothing" an existing user would return no row.
const [user] = await db
  .insert(users)
  .values({ email })
  .onConflictDoUpdate({ target: users.email, set: { email } })
  .returning();
const link = await createLoginLink(user!.id, APP_ORIGIN);
await db.$client.end();

console.log(`Open this link to sign in as ${email}. It works once, within 10 minutes:

  ${link}`);
