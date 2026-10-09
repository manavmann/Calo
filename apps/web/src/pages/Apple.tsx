import { useEffect, useRef, useState } from "react";
import { api, useApi } from "../api.ts";
import { Button, buttonClass, Card, ErrorText, Loading, PageTitle, Steps } from "../ui.tsx";

export function Apple() {
  const { data, error, reload } = useApi<{ path: string | null }>("/api/feed");
  const [copied, setCopied] = useState(false);
  const urlField = useRef<HTMLInputElement>(null);
  // Set when a new URL is on its way, so it gets focus once it's shown: the
  // first time, the button that made it is gone by then.
  const focusUrl = useRef(false);
  useEffect(() => {
    if (focusUrl.current && urlField.current) {
      focusUrl.current = false;
      urlField.current.focus();
    }
  }, [data?.path]);

  async function makeUrl() {
    if (
      data?.path &&
      !confirm("Make a new URL? The current one stops working, and you'll need to subscribe again.")
    ) {
      return;
    }
    await api("/api/feed", { method: "POST" });
    setCopied(false);
    focusUrl.current = true;
    await reload();
  }

  if (error || !data) {
    return (
      <>
        <PageTitle>Apple Calendar</PageTitle>
        {error ? <ErrorText>{error}</ErrorText> : <Loading />}
      </>
    );
  }

  // The API gives a path; the app is served from the same origin as the feed.
  const url = data.path && `${window.location.origin}${data.path}`;
  return (
    <>
      <PageTitle>Apple Calendar</PageTitle>
      <Card title="Your feed URL">
        <p className="mb-3 text-sm text-gray-600">
          Apple Calendar, or any calendar app, can subscribe to this private URL. Anyone with it
          can see your deadlines, so keep it to yourself; if it gets out, make a new one.
        </p>
        {url ? (
          <div className="space-y-3">
            <label htmlFor="feed-url" className="block text-sm font-medium text-gray-700">
              Feed URL
            </label>
            <input
              id="feed-url"
              ref={urlField}
              readOnly
              value={url}
              onFocus={(event) => event.target.select()}
              className="w-full rounded-md border border-gray-500 bg-gray-50 px-3 py-1.5 font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={async () => {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                }}
              >
                Copy URL
              </Button>
              <a href={url.replace(/^https?:/, "webcal:")} className={buttonClass("secondary")}>
                Open in Apple Calendar
              </a>
              <Button variant="danger" onClick={makeUrl}>
                Make a new URL
              </Button>
            </div>
            <p role="status" className="text-sm text-gray-500">
              {copied && "Copied to the clipboard."}
            </p>
          </div>
        ) : (
          <Button onClick={makeUrl}>Make my feed URL</Button>
        )}
      </Card>
      <Card title="Subscribe on a Mac">
        <Steps>
          <li>In Calendar, choose File, then New Calendar Subscription.</li>
          <li>Paste your feed URL and choose Subscribe.</li>
          <li>Set Auto-refresh to every 15 minutes, and choose OK.</li>
        </Steps>
      </Card>
      <Card title="Subscribe on an iPhone or iPad">
        <Steps>
          <li>Open Settings, then Apps, then Calendar, then Calendar Accounts.</li>
          <li>Choose Add Account, then Other, then Add Subscribed Calendar.</li>
          <li>Paste your feed URL and choose Next, then Save.</li>
        </Steps>
      </Card>
    </>
  );
}
