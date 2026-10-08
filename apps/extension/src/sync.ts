import { parseCanvasFeed } from "@calo/core";
import { ingest, pairDevice, Unpaired } from "./calo.ts";
import { discoverFeedUrl, FeedGone, fetchFeed, SyncError } from "./canvas.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

// Canvas serves a feed from 30 days back to 366 ahead of its own clock. The
// extension reports that window around its clock, and Calo checks it is one.
const FEED_PAST_DAYS = 30;
const FEED_FUTURE_DAYS = 366;

export type LastSync =
  | { at: string; added: number; changed: number; deleted: number }
  | { at: string; error: string };

/** Everything the extension keeps, in chrome.storage.local and nowhere else. */
export interface State {
  /** Calo's device token, from pairing. */
  deviceToken?: string;
  /** The Calo account it's paired with, to show in the popup. */
  email?: string;
  /** The student's Canvas feed URL. A credential: it never leaves this browser. */
  feedUrl?: string;
  lastSync?: LastSync;
}

export function readState(): Promise<State> {
  return chrome.storage.local.get() as Promise<State>;
}

/** What the popup shows after it asks for a pair or a sync. */
export type Outcome = { ok: true } | { ok: false; error: string };

/**
 * Pairs with the Calo account the code came from, then syncs. The feed URL is
 * found first, so a student who isn't signed in to Canvas doesn't use up the code.
 */
export async function pair(code: string): Promise<Outcome> {
  try {
    const feedUrl = await discoverFeedUrl();
    const { token, email } = await pairDevice(code.trim());
    await chrome.storage.local.set({ deviceToken: token, email, feedUrl } satisfies State);
  } catch (err) {
    return { ok: false, error: message(err) };
  }
  return syncNow();
}

/** Reads the feed, parses it here, and posts the events to Calo. */
export async function syncNow(): Promise<Outcome> {
  const state = await readState();
  if (!state.deviceToken || !state.feedUrl) {
    return { ok: false, error: "Pair with Calo first." };
  }
  let lastSync: LastSync;
  try {
    const counts = await ingest(state.deviceToken, await readFeed(state.feedUrl));
    lastSync = { at: new Date().toISOString(), ...counts };
  } catch (err) {
    if (err instanceof Unpaired) {
      // The token is dead, so it and the account it named are dropped. The
      // feed URL goes too: nothing is left that a new pairing wouldn't find again.
      await chrome.storage.local.clear();
    }
    lastSync = { at: new Date().toISOString(), error: message(err) };
  }
  await chrome.storage.local.set({ lastSync } satisfies State);
  return "error" in lastSync ? { ok: false, error: lastSync.error } : { ok: true };
}

async function readFeed(feedUrl: string) {
  const now = Date.now();
  let ics: string;
  try {
    ics = await fetchFeed(feedUrl);
  } catch (err) {
    if (!(err instanceof FeedGone)) throw err;
    // The student reset their feed URL in Canvas. Their profile has the new one.
    const fresh = await discoverFeedUrl();
    await chrome.storage.local.set({ feedUrl: fresh } satisfies State);
    ics = await fetchFeed(fresh);
  }
  let parsed;
  try {
    parsed = parseCanvasFeed(ics);
  } catch {
    throw new SyncError("Canvas's calendar feed has something Calo can't read.");
  }
  return {
    start: new Date(now - FEED_PAST_DAYS * DAY_MS).toISOString(),
    end: new Date(now + FEED_FUTURE_DAYS * DAY_MS).toISOString(),
    ...parsed,
  };
}

function message(err: unknown): string {
  if (err instanceof Unpaired) {
    return "This extension is no longer paired. Make a new code on Calo's Canvas page.";
  }
  if (err instanceof SyncError) return err.message;
  return "Something went wrong. Try again.";
}
