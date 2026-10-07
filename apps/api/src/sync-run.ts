import { CanvasError, GoogleError } from "@calo/core";
import { eq } from "drizzle-orm";
import { db } from "./db.ts";
import { pushToGoogle } from "./google-push.ts";
import { canvasConnections, syncRuns } from "./schema.ts";
import { syncUser } from "./sync.ts";

type Changes = { added: string[]; changed: string[]; deleted: string[] };

/** What the dashboard shows of a sync. */
export interface SyncSummary {
  finishedAt: Date;
  durationMs: number;
  added: number;
  changed: number;
  deleted: number;
  error: string | null;
}

/**
 * "Sync now": pulls from Canvas, then brings Google Calendar in line. An
 * extension user's events come from the extension, so for them it only pushes.
 * Null if the student hasn't connected Canvas.
 */
export async function runSync(userId: string): Promise<SyncSummary | null> {
  const [connection] = await db
    .select({ method: canvasConnections.method })
    .from(canvasConnections)
    .where(eq(canvasConnections.userId, userId));
  if (!connection) {
    return null;
  }
  return recordSync(userId, "manual", async () => {
    const changes =
      connection.method === "extension"
        ? { added: [], changed: [], deleted: [] }
        : await syncUser(userId);
    await pushToGoogle(userId);
    return changes;
  });
}

/**
 * Runs a sync and keeps a row of how it went. Canvas and Google errors are
 * recorded as a message the student can act on and returned, not thrown;
 * anything else is recorded and rethrown, since it's a bug in Calo.
 */
export async function recordSync(
  userId: string,
  source: "manual" | "extension",
  work: () => Promise<Changes>,
): Promise<SyncSummary> {
  const started = performance.now();
  let changes: Changes = { added: [], changed: [], deleted: [] };
  let error: string | null = null;
  let thrown: unknown;
  try {
    changes = await work();
  } catch (err) {
    error = errorMessage(err);
    if (!(err instanceof CanvasError || err instanceof GoogleError)) thrown = err;
  }
  const [row] = await db
    .insert(syncRuns)
    .values({
      userId,
      source,
      durationMs: Math.round(performance.now() - started),
      added: changes.added.length,
      changed: changes.changed.length,
      deleted: changes.deleted.length,
      error,
    })
    .returning();
  if (thrown !== undefined) throw thrown;
  return toSummary(row!);
}

export function toSummary(row: typeof syncRuns.$inferSelect): SyncSummary {
  const { finishedAt, durationMs, added, changed, deleted, error } = row;
  return { finishedAt, durationMs, added, changed, deleted, error };
}

// Fixed strings only: an upstream error's own text can hold a URL, and a
// feed's URL is a credential.
function errorMessage(err: unknown): string {
  if (err instanceof CanvasError) {
    if (err.status === 401) return "Canvas no longer accepts your access token. Connect Canvas again.";
    // What canvas.sfu.ca answers for a feed code it doesn't know.
    if (err.status === 400) return "Canvas no longer recognizes your feed URL. Connect Canvas again.";
    return "Canvas returned an error. Try again later.";
  }
  if (err instanceof GoogleError) return "Google returned an error. Try again later.";
  return "Something went wrong. Try again later.";
}
