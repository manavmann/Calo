import { and, count, countDistinct, desc, eq, isNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "./db.ts";
import {
  canvasConnections,
  googleConnections,
  syncedEvents,
  syncRuns,
  users,
  type User,
} from "./schema.ts";
import { requireSession } from "./session.ts";
import { runSync, toSummary } from "./sync-run.ts";

// Mounted at /api/dashboard. Everything the dashboard shows, in one request,
// and its "Sync now" button.
export const dashboard = new Hono<{ Variables: { user: User } }>();

dashboard.use(requireSession);

dashboard.get("/", async (c) => {
  const userId = c.get("user").id;
  const [[canvas], [google], [lastSync], [events]] = await Promise.all([
    db
      .select({ method: canvasConnections.method, connectedAt: canvasConnections.connectedAt })
      .from(canvasConnections)
      .where(eq(canvasConnections.userId, userId)),
    db
      .select({ revokedAt: googleConnections.revokedAt })
      .from(googleConnections)
      .where(eq(googleConnections.userId, userId)),
    db
      .select()
      .from(syncRuns)
      .where(eq(syncRuns.userId, userId))
      .orderBy(desc(syncRuns.finishedAt))
      .limit(1),
    db
      .select({ count: count() })
      .from(syncedEvents)
      .where(and(eq(syncedEvents.userId, userId), isNull(syncedEvents.deletedAt))),
  ]);
  return c.json({
    canvas: canvas ?? null,
    google: google ? { needsReconnect: google.revokedAt !== null } : null,
    lastSync: lastSync ? toSummary(lastSync) : null,
    eventCount: events!.count,
    totals: await totals(),
  });
});

dashboard.post("/sync", async (c) => {
  const summary = await runSync(c.get("user").id);
  if (!summary) {
    return c.json({ error: "Connect Canvas first." }, 409);
  }
  return c.json(summary);
});

/**
 * Counts across every student, read from the database each time: students,
 * the courses their live events come from, and syncs run, and how many of the
 * students are samples from `pnpm seed`, so the dashboard can say so.
 * `pnpm stats` prints the same numbers.
 */
export async function totals(): Promise<{
  students: number;
  sampleStudents: number;
  courses: number;
  syncs: number;
}> {
  const [[students], [samples], [courses], [syncs]] = await Promise.all([
    db.select({ count: count() }).from(users),
    db.select({ count: count() }).from(users).where(eq(users.isSample, true)),
    db
      .select({ count: countDistinct(syncedEvents.course) })
      .from(syncedEvents)
      .where(and(isNull(syncedEvents.deletedAt), ne(syncedEvents.course, ""))),
    db.select({ count: count() }).from(syncRuns),
  ]);
  return {
    students: students!.count,
    sampleStudents: samples!.count,
    courses: courses!.count,
    syncs: syncs!.count,
  };
}
