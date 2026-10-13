import { useState } from "react";
import { api, useApi, type CanvasMethod, type Dashboard as Data, type SyncSummary } from "../api.ts";
import { Link } from "../router.tsx";
import { Button, Card, ErrorText, Loading, PageTitle, relativeTime } from "../ui.tsx";

const METHOD_LABELS: Record<CanvasMethod, string> = {
  extension: "Connected with the browser extension",
  token: "Connected with an access token",
  feed: "Connected with a calendar feed URL",
};

export function Dashboard() {
  const { data, error, reload } = useApi<Data>("/api/dashboard");
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  async function syncNow() {
    if (syncing) return;
    setSyncing(true);
    setSyncError(null);
    try {
      await api<SyncSummary>("/api/dashboard/sync", { method: "POST" });
      await reload();
    } catch (err) {
      setSyncError((err as Error).message);
    } finally {
      setSyncing(false);
    }
  }

  // The heading comes first in every state, so it's the same element once the
  // data arrives and keeps focus if Layout put it there.
  if (error || !data) {
    return (
      <>
        <PageTitle>Dashboard</PageTitle>
        {error ? <ErrorText>{error}</ErrorText> : <Loading />}
      </>
    );
  }

  const { canvas, google, lastSync, eventCount, totals } = data;
  return (
    <>
      <PageTitle>Dashboard</PageTitle>

      <Card title="Sync">
        {/* Announced when a sync finishes and this changes. */}
        <div role="status">
          {lastSync ? (
            <div className="text-sm text-gray-700">
              <p>
                Last synced <time dateTime={lastSync.finishedAt}>{relativeTime(lastSync.finishedAt)}</time>{" "}
                ({new Date(lastSync.finishedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}).
              </p>
              {lastSync.error ? (
                <p className="mt-1 text-red-600">{lastSync.error}</p>
              ) : (
                <p className="mt-1 text-gray-500">
                  {lastSync.added} added, {lastSync.changed} updated, {lastSync.deleted} removed.
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-500">Not synced yet.</p>
          )}
          <p className="mt-1 text-sm text-gray-500">{eventCount} deadlines and events on your calendars.</p>
        </div>
        {canvas?.method === "extension" && (
          <p className="mt-3 text-sm text-gray-500">
            Your Canvas events come from the browser extension. Sync now here updates Google
            Calendar; to read Canvas again, use Sync now in the extension.
          </p>
        )}
        <div className="mt-4">
          {/* aria-disabled while syncing rather than disabled, which would
              take focus away from a keyboard user who pressed it. */}
          <Button onClick={syncNow} disabled={!canvas} aria-disabled={syncing}>
            {syncing ? "Syncing…" : "Sync now"}
          </Button>
          {!canvas && (
            <p className="mt-2 text-sm text-gray-500">
              <Link to="/canvas" className="text-indigo-600 hover:underline">
                Connect Canvas
              </Link>{" "}
              to sync.
            </p>
          )}
          {syncError && <ErrorText>{syncError}</ErrorText>}
        </div>
      </Card>

      <Card title="Connections">
        <ul className="divide-y divide-gray-100 text-sm">
          <Connection to="/canvas" name="Canvas" status={canvas ? METHOD_LABELS[canvas.method] : null} />
          <Connection
            to="/google"
            name="Google Calendar"
            status={google ? (google.needsReconnect ? "Needs reconnecting" : "Connected") : null}
          />
          <Connection to="/apple" name="Apple Calendar" status="Subscribe with your feed URL" />
          <Connection to="/notion" name="Notion Calendar" status="Reads your Google Calendar" />
        </ul>
      </Card>

      <Card title="Calo so far">
        <dl className="grid grid-cols-3 gap-4 text-center">
          <Total label="Students" value={totals.students} />
          <Total label="Courses" value={totals.courses} />
          <Total label="Syncs" value={totals.syncs} />
        </dl>
        {totals.sampleStudents > 0 && (
          <p className="mt-3 text-center text-xs text-gray-500">
            Includes {totals.sampleStudents.toLocaleString()} sample{" "}
            {totals.sampleStudents === 1 ? "student" : "students"} and their courses, added to
            demonstrate Calo.
          </p>
        )}
      </Card>
    </>
  );
}

function Connection({ to, name, status }: { to: string; name: string; status: string | null }) {
  return (
    <li className="flex items-center justify-between py-2">
      <div>
        <p className="font-medium text-gray-900">{name}</p>
        <p className="text-gray-500">{status ?? "Not connected"}</p>
      </div>
      <Link to={to} className="text-indigo-600 hover:underline">
        {status ? "Manage" : "Connect"}
      </Link>
    </li>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className="text-2xl font-semibold text-gray-900">{value.toLocaleString()}</dd>
    </div>
  );
}
