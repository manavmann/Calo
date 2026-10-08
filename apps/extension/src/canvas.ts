// The extension's only contact with Canvas. Neither the feed URL nor anything
// from these requests goes to Calo except the parsed events (see sync.ts).

/** Something went wrong that the student can act on; the message tells them how. */
export class SyncError extends Error {}

/** The feed URL Canvas answered with is gone (the student reset it), so it has to be found again. */
export class FeedGone extends Error {}

// The student's own feed, as in canvasFeedUrl in @calo/core, on this build's Canvas.
const FEED_PATH = /^\/feeds\/calendars\/user_[A-Za-z0-9]+\.ics$/;

/**
 * Finds the student's calendar feed URL with their logged-in Canvas session:
 * their profile's `calendar.ics`. This is the one request that carries Canvas's
 * cookies, and the URL it finds stays in this browser.
 */
export async function discoverFeedUrl(): Promise<string> {
  const notSignedIn = new SyncError(
    `Sign in to ${new URL(CANVAS_ORIGIN).hostname} in this browser, then try again.`,
  );
  let res: Response;
  try {
    // A redirect here means Canvas is sending the browser to its login page.
    res = await fetch(`${CANVAS_ORIGIN}/api/v1/users/self/profile`, {
      credentials: "include",
      redirect: "error",
    });
  } catch {
    throw notSignedIn;
  }
  if (!res.ok) throw notSignedIn;
  // Canvas prefixes JSON it serves to a cookie session with "while(1);", so
  // another site can't read it by loading it as a script.
  const profile = JSON.parse((await res.text()).replace(/^while\(1\);/, "")) as {
    calendar?: { ics?: unknown };
  };
  const url = URL.parse(String(profile.calendar?.ics));
  if (url?.origin !== CANVAS_ORIGIN || !FEED_PATH.test(url.pathname)) {
    throw new SyncError("Canvas didn't give a calendar feed for your account.");
  }
  // Canvas ignores any query or fragment, so they're dropped.
  return `${CANVAS_ORIGIN}${url.pathname}`;
}

/**
 * Fetches the feed. Without cookies: the URL is the credential, so the
 * student's Canvas session isn't needed or sent.
 */
export async function fetchFeed(feedUrl: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(feedUrl, { credentials: "omit", redirect: "error" });
  } catch {
    throw new SyncError("Couldn't reach Canvas. Check your connection and try again.");
  }
  // What Canvas answers for a feed code it doesn't know.
  if (res.status === 400 || res.status === 404) throw new FeedGone();
  if (!res.ok) throw new SyncError("Canvas returned an error. Try again later.");
  return res.text();
}
