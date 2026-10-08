import type { CaloEvent } from "@calo/core";
import { SyncError } from "./canvas.ts";

/** Calo no longer accepts the device token: the student paired another extension, or connected Canvas another way. */
export class Unpaired extends Error {}

/** Trades a pairing code from Calo's Canvas page for a device token. */
export async function pairDevice(code: string): Promise<{ token: string; email: string }> {
  return post("/api/extension/pair", { code });
}

export interface IngestBody {
  start: string;
  end: string;
  events: CaloEvent[];
  ambiguousIds: string[];
}

/** Posts a sync's events. Returns how many Calo added, changed and deleted. */
export async function ingest(
  token: string,
  body: IngestBody,
): Promise<{ added: number; changed: number; deleted: number }> {
  return post("/api/extension/ingest", body, token);
}

async function post<T>(path: string, body: object, token?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${CALO_ORIGIN}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new SyncError("Couldn't reach Calo. Check your connection and try again.");
  }
  if (res.status === 401) throw new Unpaired();
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new SyncError(json?.error ?? "Calo returned an error. Try again later.");
  return json as T;
}
