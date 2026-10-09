import { useRef, useState, type FormEvent } from "react";
import { api, useApi, type CanvasConnection, type CanvasMethod } from "../api.ts";
import { Button, Card, ErrorText, Loading, PageTitle, Steps } from "../ui.tsx";

const METHOD_NAMES: Record<CanvasMethod, string> = {
  extension: "the browser extension",
  token: "an access token",
  feed: "a calendar feed URL",
};

export function Canvas() {
  const { data, error, reload } = useApi<CanvasConnection>("/api/canvas/connection");
  const status = useRef<HTMLDivElement>(null);

  async function disconnect() {
    if (!confirm("Disconnect Canvas? Your calendars keep what's there but stop updating.")) return;
    await api("/api/canvas/connection", { method: "DELETE" });
    // The button is about to go, so focus moves to what replaces it.
    status.current?.focus();
    await reload();
  }

  if (error || !data) {
    return (
      <>
        <PageTitle>Canvas</PageTitle>
        {error ? <ErrorText>{error}</ErrorText> : <Loading />}
      </>
    );
  }

  return (
    <>
      <PageTitle>Canvas</PageTitle>
      <Card>
        <div ref={status} tabIndex={-1}>
          {data.connected ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="text-gray-700">
                Connected with {METHOD_NAMES[data.method]} since{" "}
                {new Date(data.connectedAt).toLocaleDateString()}. Connecting another way replaces it.
              </p>
              <Button variant="danger" onClick={disconnect}>
                Disconnect
              </Button>
            </div>
          ) : (
            <p className="text-sm text-gray-700">
              Not connected. Choose one of the ways below. The browser extension is the easiest.
            </p>
          )}
        </div>
      </Card>
      <ExtensionPairing />
      <SecretForm
        title="Access token"
        field="token"
        label="Canvas access token"
        onConnected={reload}
        steps={
          <>
            <li>In Canvas, open Account, then Settings.</li>
            <li>Under Approved Integrations, choose New Access Token and make one.</li>
            <li>Paste it here. Calo stores it encrypted and only uses it to read your planner.</li>
          </>
        }
      />
      <SecretForm
        title="Calendar feed URL"
        field="url"
        label="Canvas calendar feed URL"
        onConnected={reload}
        steps={
          <>
            <li>In Canvas, open Calendar.</li>
            <li>Choose Calendar Feed at the bottom right, and copy the link.</li>
            <li>Paste it here.</li>
          </>
        }
      />
    </>
  );
}

function ExtensionPairing() {
  const [pairing, setPairing] = useState<{ code: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function makeCode() {
    setPairing(await api("/api/extension/pairing-code", { method: "POST" }));
    setCopied(false);
  }

  async function copy() {
    await navigator.clipboard.writeText(pairing!.code);
    setCopied(true);
  }

  return (
    <Card title="Browser extension">
      <p className="mb-3 text-sm text-gray-600">
        The Calo extension for Chrome reads your Canvas calendar while you're signed in to
        Canvas. Your Canvas login and calendar feed stay in your browser; Calo only receives the
        deadlines.
      </p>
      <Steps>
        <li>Install the Calo extension and open it.</li>
        <li>Make a pairing code here, copy it, and paste it into the extension.</li>
      </Steps>
      <div className="mt-4 space-y-2">
        <Button onClick={makeCode}>{pairing ? "Make a new code" : "Make a pairing code"}</Button>
        {pairing && (
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-gray-100 px-2 py-1 text-sm">{pairing.code}</code>
            <Button variant="secondary" onClick={copy}>
              Copy
            </Button>
          </div>
        )}
        {/* There before any code, so screen readers announce a new code and a
            copy when this changes, without reading the code itself out. */}
        <p role="status" className="text-xs text-gray-500">
          {pairing &&
            `${copied ? "Copied. " : "Code ready. "}It works once, until ${new Date(pairing.expiresAt).toLocaleTimeString()}.`}
        </p>
      </div>
    </Card>
  );
}

function SecretForm(props: {
  title: string;
  field: "token" | "url";
  label: string;
  steps: React.ReactNode;
  onConnected: () => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/canvas/connection/${props.field === "token" ? "token" : "feed"}`, {
        method: "PUT",
        json: { [props.field]: value },
      });
      setValue("");
      await props.onConnected();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const id = `canvas-${props.field}`;
  return (
    <Card title={props.title}>
      <Steps>{props.steps}</Steps>
      <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="block text-sm font-medium text-gray-700">
            {props.label}
          </label>
          <input
            id={id}
            type="password"
            autoComplete="off"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="mt-1 w-full rounded-md border border-gray-500 px-3 py-1.5 text-sm"
          />
        </div>
        {/* Never disabled: that would take focus from a keyboard user who just pressed it. */}
        <Button type="submit" aria-disabled={busy || !value.trim()}>
          {busy ? "Connecting…" : "Connect"}
        </Button>
      </form>
      {error && <ErrorText id={`${id}-error`}>{error}</ErrorText>}
    </Card>
  );
}
