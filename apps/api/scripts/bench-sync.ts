// Times the access-token sync for a real student, against the real Canvas:
//   pnpm bench:sync you@sfu.ca            print the results
//   pnpm bench:sync you@sfu.ca --write    also put them in docs/performance.md
// On a deployed server, add --allow-remote-database to run it against that
// server's database.
// The student must have connected Canvas with an access token in the web app.
// Runs RUNS syncs, PAUSE_MS apart, and reports the median and 95th percentile
// of each sync's total time, Canvas pull and database apply, and how many
// requests each sync sent Canvas, and how many new connections (TCP and TLS)
// they needed. It changes nothing a normal sync wouldn't, but like the other
// dev scripts it only touches a local database unless told otherwise.
import { subscribe } from "node:diagnostics_channel";
import { cpus, release, totalmem, type } from "node:os";
import { readFileSync, writeFileSync } from "node:fs";
import { CanvasError } from "@calo/core";
import { and, count, eq, isNull, sql } from "drizzle-orm";
import { db } from "../src/db.ts";
import { canvasConnections, syncedEvents, users } from "../src/schema.ts";
import { syncUser, type SyncTimings } from "../src/sync.ts";
import { assertLocalDatabase } from "./local-database.ts";

const RUNS = 30;
const PAUSE_MS = 1000;
const DOC = new URL("../../../docs/performance.md", import.meta.url);

if (!process.argv.includes("--allow-remote-database")) {
  assertLocalDatabase();
}

const email = process.argv[2]?.trim().toLowerCase();
if (!email || email.startsWith("--")) {
  console.error("Usage: pnpm bench:sync you@sfu.ca [--write] [--allow-remote-database]");
  process.exit(1);
}
const [student] = await db
  .select({ id: users.id, method: canvasConnections.method })
  .from(users)
  .innerJoin(canvasConnections, eq(canvasConnections.userId, users.id))
  .where(eq(users.email, email));
if (student?.method !== "token") {
  console.error(`${email} hasn't connected Canvas with an access token. Do that on the web app's Canvas page.`);
  process.exit(1);
}

// Counts the requests each sync sends Canvas. Only the count: the URLs carry
// nothing secret for the planner, but nothing about them is printed anyway.
let canvasRequests = 0;
// And the connections fetch had to open for them. fetch keeps connections
// alive between requests, so after the first sync this shows whether Canvas
// let the last one stay open.
let newConnections = 0;
subscribe("undici:client:connected", (message) => {
  const { connectParams } = message as { connectParams: { host: string } };
  if (connectParams.host === "canvas.sfu.ca") newConnections++;
});
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (new URL(input instanceof Request ? input.url : input).origin === "https://canvas.sfu.ca") {
    canvasRequests++;
  }
  return realFetch(input, init);
};

interface Run {
  totalMs: number;
  canvasMs: number;
  applyMs: number;
  requests: number;
  connections: number;
}
const runs: Run[] = [];
for (let i = 1; i <= RUNS; i++) {
  canvasRequests = 0;
  newConnections = 0;
  const timings: SyncTimings = {};
  const started = performance.now();
  try {
    await syncUser(student.id, timings);
  } catch (err) {
    if (err instanceof CanvasError) {
      console.error(`Run ${i}: ${err.message}. Connect Canvas again on the web app's Canvas page.`);
      process.exit(1);
    }
    throw err;
  }
  const run = {
    totalMs: performance.now() - started,
    canvasMs: timings.canvasMs!,
    applyMs: timings.applyMs!,
    requests: canvasRequests,
    connections: newConnections,
  };
  runs.push(run);
  console.log(
    `run ${String(i).padStart(2)}: ${ms(run.totalMs)} total, ${run.requests} Canvas request(s), ${run.connections} new connection(s)`,
  );
  if (i < RUNS) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
}

const [version] = (await db.execute(sql`show server_version`)) as unknown as {
  server_version: string;
}[];
const [live] = await db
  .select({ items: count() })
  .from(syncedEvents)
  .where(and(eq(syncedEvents.userId, student.id), isNull(syncedEvents.deletedAt)));
await db.$client.end();

const report = `Measured ${new Date().toISOString().slice(0, 10)} by \`pnpm bench:sync\`: ${RUNS} syncs, ${PAUSE_MS / 1000} s apart, for one student with ${live!.items} live items.

| Machine | |
| --- | --- |
| CPU | ${cpus()[0]!.model}, ${cpus().length} cores |
| Memory | ${Math.round(totalmem() / 2 ** 30)} GB |
| OS | ${type()} ${release()} |
| Node.js | ${process.version} |
| PostgreSQL | ${version!.server_version}, at ${db.$client.options.host.join(", ")} |

| Per sync | Median | p95 |
| --- | --- | --- |
| Total | ${ms(median(runs.map((r) => r.totalMs)))} | ${ms(p95(runs.map((r) => r.totalMs)))} |
| Canvas pull | ${ms(median(runs.map((r) => r.canvasMs)))} | ${ms(p95(runs.map((r) => r.canvasMs)))} |
| Database apply | ${ms(median(runs.map((r) => r.applyMs)))} | ${ms(p95(runs.map((r) => r.applyMs)))} |
| Canvas API requests | ${median(runs.map((r) => r.requests))} | ${p95(runs.map((r) => r.requests))} |

New connections to Canvas, by run: ${runs.map((r) => r.connections).join(", ")}.

<details>
<summary>Every run</summary>

| Run | Total | Canvas pull | Database apply | Canvas requests | New connections |
| --- | --- | --- | --- | --- | --- |
${runs.map((r, i) => `| ${i + 1} | ${ms(r.totalMs)} | ${ms(r.canvasMs)} | ${ms(r.applyMs)} | ${r.requests} | ${r.connections} |`).join("\n")}

</details>`;

console.log(`\n${report}`);
if (process.argv.includes("--write")) {
  const doc = readFileSync(DOC, "utf8");
  const start = "<!-- bench:start -->";
  const end = "<!-- bench:end -->";
  const before = doc.slice(0, doc.indexOf(start) + start.length);
  const after = doc.slice(doc.indexOf(end));
  writeFileSync(DOC, `${before}\n${report}\n${after}`);
  console.log("\nWrote the results to docs/performance.md.");
}

function ms(value: number): string {
  return `${Math.round(value)} ms`;
}

// The middle value, or the mean of the two middle values.
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(mid)]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

// Nearest rank: the smallest value at least 95% of the runs are at or under.
function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1]!;
}
