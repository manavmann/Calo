// Applies the migrations in drizzle/ that the database hasn't had yet:
//   pnpm --filter @calo/api db:migrate
// For production. Development uses db:push, which skips migration files.
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db } from "../src/db.ts";

await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
await db.$client.end();
console.log("Migrations applied.");
