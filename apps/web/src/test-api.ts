import { vi } from "vitest";

type Answer = { status?: number; json?: unknown };

/**
 * Stands in for the API, by stubbing fetch. `routes` maps "METHOD /path" to an
 * answer, or a function of the request's JSON body that returns one; a test
 * can change an entry mid-way, as the server's state would change. Returns
 * every request made, in order.
 */
export function fakeApi(routes: Record<string, Answer | ((body: any) => Answer | Promise<Answer>)>) {
  const requests: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    requests.push({ method, path, body });
    const route = routes[`${method} ${path}`];
    if (!route) throw new Error(`Unexpected request: ${method} ${path}`);
    const { status = 200, json = {} } = typeof route === "function" ? await route(body) : route;
    return status === 204 ? new Response(null, { status }) : Response.json(json, { status });
  });
  return requests;
}
