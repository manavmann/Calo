// Vitest's global setup (see vitest.config.ts): runs once before any test
// file. Recreates the test database from the migrations in drizzle/, the same
// ones production runs, so every run starts empty and also checks that the
// migrations build a schema the code works with.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import type { TestProject } from "vitest/node";

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url));

export default async function setup(project: TestProject) {
  await recreateDatabase(project.config.env.DATABASE_URL!);
}

/** Drops and recreates the database at `databaseUrl`, then runs the migrations. The e2e tests use it too. */
export async function recreateDatabase(databaseUrl: string): Promise<void> {
  const url = new URL(databaseUrl);
  const name = url.pathname.slice(1);
  // This drops the database, so it refuses one that isn't clearly for tests.
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing to recreate ${name}: the test database's name must end in _test.`);
  }

  // A database can't be dropped or created from a connection to itself.
  const maintenance = new URL(url);
  maintenance.pathname = "/postgres";
  const admin = postgres(maintenance.href, { onnotice: () => {} });
  await admin`drop database if exists ${admin(name)} with (force)`;
  await admin`create database ${admin(name)}`;
  await admin.end();

  const client = postgres(url.href, { onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
  await client.end();
}
