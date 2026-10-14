// Run against the database and app origin configured for this environment.
import { eq } from "drizzle-orm";
import { db } from "../src/db.ts";
import { createLoginLink } from "../src/login-link.ts";
import { users } from "../src/schema.ts";
import { APP_ORIGIN } from "./local-database.ts";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: pnpm --filter @calo/api login-link <email>");
  process.exit(1);
}

try {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (user) {
    console.log(await createLoginLink(user.id, APP_ORIGIN));
  } else {
    console.error(`No Calo account found for ${email}.`);
    process.exitCode = 1;
  }
} finally {
  await db.$client.end();
}
