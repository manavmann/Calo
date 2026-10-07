import { db } from "../src/db.ts";

// The dev scripts can sign in as anyone, so they refuse any database that isn't
// on this machine, such as one reached with a production DATABASE_URL. This
// checks the hosts the driver will actually connect to, not a re-parse of the URL.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function assertLocalDatabase(): void {
  const hosts = db.$client.options.host;
  if (!hosts.every((host) => LOCAL_HOSTS.has(host))) {
    console.error(`Refusing to run: DATABASE_URL points at ${hosts.join(", ")}, not a local database.`);
    process.exit(1);
  }
}

/** Where the dev scripts' sign-in links start: the web app, which proxies /api. */
export const APP_ORIGIN = process.env.APP_ORIGIN ?? "http://localhost:5173";
