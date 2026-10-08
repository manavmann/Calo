import type { Message } from "./background.ts";
import type { Outcome, State } from "./sync.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

$<HTMLAnchorElement>("calo-link").href = `${CALO_ORIGIN}/canvas`;

function render(state: State) {
  const paired = Boolean(state.deviceToken);
  $("unpaired").hidden = paired;
  $("paired").hidden = !paired;
  $("email").textContent = state.email ?? "";
  const last = state.lastSync;
  $("last-sync").textContent = !last
    ? "Not synced yet."
    : "error" in last
      ? `Last sync failed ${time(last.at)}.`
      : `Synced ${time(last.at)}: ${last.added} added, ${last.changed} updated, ${last.deleted} removed.`;
  if (last && "error" in last) $("message").textContent = last.error;
}

function time(iso: string): string {
  return new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

// The background service worker does the work; the popup only asks and shows.
async function send(message: Message, button: HTMLButtonElement, busyLabel: string) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = busyLabel;
  $("message").textContent = "";
  const outcome: Outcome = await chrome.runtime.sendMessage(message);
  button.disabled = false;
  button.textContent = label;
  if (!outcome.ok) $("message").textContent = outcome.error;
}

$("pair").addEventListener("click", () => {
  const code = $<HTMLInputElement>("code").value;
  if (code.trim()) void send({ type: "pair", code }, $("pair"), "Pairing…");
});
$("sync").addEventListener("click", () => void send({ type: "sync" }, $("sync"), "Syncing…"));

const readState = () => chrome.storage.local.get() as Promise<State>;
chrome.storage.local.onChanged.addListener(async () => render(await readState()));
render(await readState());
