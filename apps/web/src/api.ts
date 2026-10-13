import { useCallback, useEffect, useState } from "react";

/** The API answered with an error status. `message` is its error text, meant for the student. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Calls the API, which is on the same origin (Vite proxies it in development),
 * so the session cookie goes along. `json` is sent as the body.
 */
export async function api<T>(
  path: string,
  { json, ...init }: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: json === undefined ? init.headers : { "Content-Type": "application/json" },
    body: json === undefined ? init.body : JSON.stringify(json),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body?.error ?? "Something went wrong. Try again.");
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

/** GETs `path` on mount. `reload` fetches it again, keeping the old data on screen meanwhile. */
export function useApi<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [path]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, reload };
}

// The API's responses, as the pages read them.

export interface Me {
  id: string;
  email: string;
}

export type CanvasMethod = "token" | "feed" | "extension";

export interface SyncSummary {
  finishedAt: string;
  durationMs: number;
  added: number;
  changed: number;
  deleted: number;
  error: string | null;
}

export interface Dashboard {
  canvas: { method: CanvasMethod; connectedAt: string } | null;
  google: { needsReconnect: boolean } | null;
  lastSync: SyncSummary | null;
  eventCount: number;
  totals: { students: number; sampleStudents: number; courses: number; syncs: number };
}

export type CanvasConnection =
  | { connected: false }
  | { connected: true; method: CanvasMethod; connectedAt: string };

export type GoogleConnection =
  | { connected: false }
  | { connected: true; needsReconnect: boolean; connectedAt: string };
