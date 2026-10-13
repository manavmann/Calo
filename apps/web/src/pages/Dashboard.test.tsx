import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Dashboard as Data } from "../api.ts";
import { fakeApi } from "../test-api.ts";
import { Dashboard } from "./Dashboard.tsx";

const synced: Data = {
  canvas: { method: "token", connectedAt: "2026-12-01T10:00:00Z" },
  google: { needsReconnect: false },
  lastSync: {
    finishedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    durationMs: 412,
    added: 2,
    changed: 1,
    deleted: 0,
    error: null,
  },
  eventCount: 14,
  totals: { students: 3, sampleStudents: 0, courses: 7, syncs: 9 },
};

describe("Dashboard", () => {
  it("shows the heading while loading, then the last sync, connections and totals", async () => {
    fakeApi({ "GET /api/dashboard": { json: synced } });
    render(<Dashboard />);
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeTruthy();
    expect(screen.getByText("Loading…")).toBeTruthy();

    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("Last synced 5 minutes ago");
    expect(status.textContent).toContain("2 added, 1 updated, 0 removed.");
    expect(status.textContent).toContain("14 deadlines and events");
    expect(screen.getByText("Connected with an access token")).toBeTruthy();
    expect(screen.getByText("Connected")).toBeTruthy();
    const totals = screen.getAllByRole("definition").map((dd) => dd.textContent);
    expect(totals).toEqual(["3", "7", "9"]);
    expect(screen.queryByText(/sample/)).toBeNull();
  });

  it("says how many of the students are samples", async () => {
    fakeApi({
      "GET /api/dashboard": {
        json: { ...synced, totals: { students: 80, sampleStudents: 79, courses: 27, syncs: 9 } },
      },
    });
    render(<Dashboard />);
    expect(
      await screen.findByText(
        "Includes 79 sample students and their courses, added to demonstrate Calo.",
      ),
    ).toBeTruthy();
  });

  it("syncs, shows the new result, and keeps focus on the button throughout", async () => {
    let data = synced;
    const requests = fakeApi({
      "GET /api/dashboard": () => ({ json: data }),
      "POST /api/dashboard/sync": () => {
        data = { ...synced, lastSync: { ...synced.lastSync!, added: 0, changed: 0, deleted: 3 } };
        return { json: data.lastSync };
      },
    });
    render(<Dashboard />);
    const button = await screen.findByRole("button", { name: "Sync now" });
    await userEvent.click(button);
    expect(await screen.findByText("0 added, 0 updated, 3 removed.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Sync now" }));
    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /api/dashboard",
      "POST /api/dashboard/sync",
      "GET /api/dashboard",
    ]);
  });

  it("ignores a second press while a sync is running", async () => {
    let finish!: () => void;
    const requests = fakeApi({
      "GET /api/dashboard": { json: synced },
      "POST /api/dashboard/sync": () =>
        new Promise((resolve) => (finish = () => resolve({ json: synced.lastSync }))),
    });
    render(<Dashboard />);
    const button = await screen.findByRole("button", { name: "Sync now" });
    await userEvent.click(button);
    expect(button.textContent).toBe("Syncing…");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(button);
    finish();
    await screen.findByRole("button", { name: "Sync now" });
    expect(requests.filter(({ method }) => method === "POST")).toHaveLength(1);
  });

  it("announces a failed sync", async () => {
    fakeApi({
      "GET /api/dashboard": { json: synced },
      "POST /api/dashboard/sync": { status: 502, json: { error: "Canvas returned an error. Try again later." } },
    });
    render(<Dashboard />);
    await userEvent.click(await screen.findByRole("button", { name: "Sync now" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Canvas returned an error. Try again later.",
    );
  });

  it("shows the last sync's own error", async () => {
    fakeApi({
      "GET /api/dashboard": {
        json: { ...synced, lastSync: { ...synced.lastSync!, error: "Canvas no longer accepts your access token. Connect Canvas again." } },
      },
    });
    render(<Dashboard />);
    expect(await screen.findByText(/no longer accepts your access token/)).toBeTruthy();
  });

  it("can't sync before Canvas is connected, and says where to connect it", async () => {
    fakeApi({
      "GET /api/dashboard": {
        json: { ...synced, canvas: null, google: null, lastSync: null, eventCount: 0 },
      },
    });
    render(<Dashboard />);
    expect(await screen.findByText("Not synced yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sync now" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("link", { name: "Connect Canvas" }).getAttribute("href")).toBe("/canvas");
    expect(screen.getAllByText("Not connected")).toHaveLength(2);
  });

  it("explains Sync now for a student on the extension, and a dead Google token", async () => {
    fakeApi({
      "GET /api/dashboard": {
        json: { ...synced, canvas: { method: "extension", connectedAt: synced.canvas!.connectedAt }, google: { needsReconnect: true } },
      },
    });
    render(<Dashboard />);
    expect(await screen.findByText(/use Sync now in the extension/)).toBeTruthy();
    expect(screen.getByText("Needs reconnecting")).toBeTruthy();
  });

  it("announces it when the dashboard can't load", async () => {
    fakeApi({ "GET /api/dashboard": { status: 500, json: { error: "Something went wrong. Try again." } } });
    render(<Dashboard />);
    expect((await screen.findByRole("alert")).textContent).toBe("Something went wrong. Try again.");
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeTruthy();
  });

  it("falls back to a general message when the API gives no error text", async () => {
    fakeApi({ "GET /api/dashboard": { status: 502, json: null } });
    render(<Dashboard />);
    expect((await screen.findByRole("alert")).textContent).toBe("Something went wrong. Try again.");
  });
});
