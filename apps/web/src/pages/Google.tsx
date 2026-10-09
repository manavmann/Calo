import { useRef } from "react";
import { api, useApi, type GoogleConnection } from "../api.ts";
import { Button, buttonClass, Card, ErrorText, Loading, PageTitle } from "../ui.tsx";

// What /api/google/callback reports in ?error=.
const CALLBACK_ERRORS: Record<string, string> = {
  expired: "That attempt expired. Connect again.",
  cancelled: "Google Calendar wasn't connected.",
  permission:
    "Calo needs permission to manage its own calendar. Connect again and leave that box ticked.",
  google: "Google returned an error. Try connecting again.",
};

export function Google() {
  const { data, error, reload } = useApi<GoogleConnection>("/api/google");
  const params = new URLSearchParams(window.location.search);
  const callbackError = params.get("error");
  const status = useRef<HTMLDivElement>(null);

  async function disconnect() {
    if (!confirm("Disconnect Google Calendar? Calo deletes its calendar from your account.")) return;
    await api("/api/google", { method: "DELETE" });
    // The button is about to go, so focus moves to what replaces it.
    status.current?.focus();
    await reload();
  }

  if (error || !data) {
    return (
      <>
        <PageTitle>Google Calendar</PageTitle>
        {error ? <ErrorText>{error}</ErrorText> : <Loading />}
      </>
    );
  }

  return (
    <>
      <PageTitle>Google Calendar</PageTitle>
      {params.has("connected") && (
        <p className="rounded-md bg-green-50 p-3 text-sm text-green-700">
          Google Calendar connected. Its Calo calendar fills in on the next sync.
        </p>
      )}
      {callbackError && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {CALLBACK_ERRORS[callbackError] ?? CALLBACK_ERRORS.google}
        </p>
      )}
      <Card>
        <p className="text-sm text-gray-600">
          Calo makes a calendar called “Calo” in your Google account and keeps your Canvas
          deadlines on it. It can only see and change that one calendar, none of your others.
        </p>
        <div ref={status} tabIndex={-1} className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          {data.connected ? (
            <>
              <span className={data.needsReconnect ? "text-red-600" : "text-gray-700"}>
                {data.needsReconnect
                  ? "Google stopped accepting Calo's access. Connect again to keep syncing."
                  : `Connected since ${new Date(data.connectedAt).toLocaleDateString()}.`}
              </span>
              {data.needsReconnect && (
                <a href="/api/google/connect" className={buttonClass()}>
                  Reconnect
                </a>
              )}
              <Button variant="danger" onClick={disconnect}>
                Disconnect
              </Button>
            </>
          ) : (
            <a href="/api/google/connect" className={buttonClass()}>
              Connect Google Calendar
            </a>
          )}
        </div>
      </Card>
    </>
  );
}
