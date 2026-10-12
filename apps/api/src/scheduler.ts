import { and, eq, gt, inArray, notExists } from "drizzle-orm";
import { db } from "./db.ts";
import { canvasConnections, syncRuns } from "./schema.ts";
import { runSync } from "./sync-run.ts";

// Syncs token and feed users in the background, an hour apart. Extension users
// sync from their browser, so they're left out. It runs inside the API
// process: every instance runs its own, so with more than one instance a
// student can be synced more than once an hour (see docs/architecture.md).

const SYNC_EVERY_MS = 60 * 60 * 1000;
const CHECK_EVERY_MS = 5 * 60 * 1000;

/**
 * Syncs every token or feed user with no sync in the last hour, one after
 * another so Canvas sees one request at a time. Returns who it synced.
 */
export async function runDueSyncs(now = Date.now()): Promise<string[]> {
  const due = await db
    .select({ userId: canvasConnections.userId })
    .from(canvasConnections)
    .where(
      and(
        inArray(canvasConnections.method, ["token", "feed"]),
        notExists(
          db
            .select()
            .from(syncRuns)
            .where(
              and(
                eq(syncRuns.userId, canvasConnections.userId),
                gt(syncRuns.finishedAt, new Date(now - SYNC_EVERY_MS)),
              ),
            ),
        ),
      ),
    );
  for (const { userId } of due) {
    try {
      await runSync(userId, "scheduled");
    } catch (err) {
      // Already recorded on the user's sync run; one user's failure doesn't
      // stop the rest.
      logFailure(`Scheduled sync failed for user ${userId}`, err);
    }
  }
  return due.map(({ userId }) => userId);
}

/** Checks for due syncs now and every five minutes, for as long as the API runs. */
export function startScheduler(): void {
  let checking = false;
  const check = async () => {
    // A slow round is left to finish rather than overlapped.
    if (checking) return;
    checking = true;
    try {
      await runDueSyncs();
    } catch (err) {
      logFailure("Scheduled syncs couldn't start", err);
    } finally {
      checking = false;
    }
  };
  void check();
  setInterval(check, CHECK_EVERY_MS);
}

// The error's message and stack, so a failure can be traced from the logs,
// with anything shaped like a credential masked first: an error can quote a
// request or a connection string.
function logFailure(context: string, err: unknown): void {
  const detail = err instanceof Error ? (err.stack ?? `${err.name}: ${err.message}`) : String(err);
  console.error(`${context}: ${maskCredentials(detail)}`);
}

/** `text` with connection-string passwords, feed URL secrets and bearer tokens replaced by ***. */
export function maskCredentials(text: string): string {
  return text
    .replace(/(\/\/[^/\s:@]+:)[^@\s]+@/g, "$1***@")
    .replace(/(\/feeds\/calendars\/user_)[A-Za-z0-9]+/g, "$1***")
    .replace(/(Bearer\s+)\S+/gi, "$1***");
}
