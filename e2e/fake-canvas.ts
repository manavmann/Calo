import { createServer, type IncomingMessage } from "node:http";
import { CANVAS } from "./env.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A Canvas item as its calendar feed writes it, due `days` from now. */
export function feedItem(uid: string, title: string, days: number): string {
  const due = new Date(Date.now() + days * DAY_MS).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const id = uid.split("-").pop();
  return [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTART:${due}`,
    `DTEND:${due}`,
    `SUMMARY:${title} [CMPT 225 D100]`,
    `URL:https://canvas.sfu.ca/calendar?include_contexts=course_62841#assignment_${id}`,
    "END:VEVENT",
  ].join("\r\n");
}

/**
 * Stands in for canvas.sfu.ca: a profile that needs the session cookie, and a
 * feed that only needs its URL. Records every request, so tests can check
 * which ones carried the cookie.
 */
export async function startFakeCanvas() {
  const canvas = {
    /** The secret part of the feed URL. Changing it is like resetting the feed in Canvas. */
    feedToken: "FeedSecret123",
    items: [] as string[],
    requests: [] as { path: string; cookie: string | undefined }[],
    feedUrl: () => `${CANVAS}/feeds/calendars/user_${canvas.feedToken}.ics`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };

  const server = createServer((req: IncomingMessage, res) => {
    const path = req.url!;
    canvas.requests.push({ path, cookie: req.headers.cookie });
    if (path === "/api/v1/users/self/profile") {
      if (!req.headers.cookie?.includes("canvas_session=signed-in")) {
        res.writeHead(401, { "Content-Type": "application/json" }).end('{"status":"unauthenticated"}');
        return;
      }
      // Canvas's prefix for JSON served to a cookie session.
      const profile = { id: 1, name: "Alex Student", calendar: { ics: canvas.feedUrl() } };
      res.writeHead(200, { "Content-Type": "application/json" }).end(`while(1);${JSON.stringify(profile)}`);
      return;
    }
    if (path === new URL(canvas.feedUrl()).pathname) {
      const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", ...canvas.items, "END:VCALENDAR", ""];
      res.writeHead(200, { "Content-Type": "text/calendar" }).end(ics.join("\r\n"));
      return;
    }
    // What Canvas answers for a feed code it doesn't know.
    res.writeHead(path.startsWith("/feeds/") ? 400 : 404).end();
  });
  const { hostname, port } = new URL(CANVAS);
  await new Promise<void>((resolve) => server.listen(Number(port), hostname, resolve));
  return canvas;
}
