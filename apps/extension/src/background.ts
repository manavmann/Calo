import { pair, syncNow, type Outcome } from "./sync.ts";

// The service worker: syncs every hour, and does what the popup asks. The
// popup only sends messages, so a sync keeps going if it closes mid-way.

const ALARM = "sync";

// Chrome keeps alarms across restarts only as a best effort, so it's set again
// whenever the extension starts.
async function scheduleSync() {
  if (!(await chrome.alarms.get(ALARM))) {
    await chrome.alarms.create(ALARM, { periodInMinutes: 60 });
  }
}
chrome.runtime.onInstalled.addListener(scheduleSync);
chrome.runtime.onStartup.addListener(scheduleSync);

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM) await syncNow();
});

export type Message = { type: "pair"; code: string } | { type: "sync" };

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  const work: Promise<Outcome> = message.type === "pair" ? pair(message.code) : syncNow();
  void work.then(sendResponse);
  // Keeps the channel open for the answer.
  return true;
});
