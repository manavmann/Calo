import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeApi } from "../test-api.ts";
import { Google } from "./Google.tsx";

const connectedAt = "2026-12-01T10:00:00Z";

describe("Google Calendar", () => {
  it("links to the OAuth flow when not connected", async () => {
    fakeApi({ "GET /api/google": { json: { connected: false } } });
    render(<Google />);
    const link = await screen.findByRole("link", { name: "Connect Google Calendar" });
    expect(link.getAttribute("href")).toBe("/api/google/connect");
  });

  it.each([
    ["expired", "That attempt expired. Connect again."],
    ["cancelled", "Google Calendar wasn't connected."],
    ["permission", "Calo needs permission to manage its own calendar. Connect again and leave that box ticked."],
    ["google", "Google returned an error. Try connecting again."],
    ["something-new", "Google returned an error. Try connecting again."],
  ])("explains ?error=%s from the OAuth callback", async (code, message) => {
    window.history.replaceState(null, "", `/google?error=${code}`);
    fakeApi({ "GET /api/google": { json: { connected: false } } });
    render(<Google />);
    expect(await screen.findByText(message)).toBeTruthy();
  });

  it("confirms a new connection", async () => {
    window.history.replaceState(null, "", "/google?connected");
    fakeApi({ "GET /api/google": { json: { connected: true, needsReconnect: false, connectedAt } } });
    render(<Google />);
    expect(await screen.findByText(/Google Calendar connected\./)).toBeTruthy();
    expect(screen.getByText(/Connected since/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Reconnect" })).toBeNull();
  });

  it("asks to reconnect when Google stopped accepting Calo's access", async () => {
    fakeApi({ "GET /api/google": { json: { connected: true, needsReconnect: true, connectedAt } } });
    render(<Google />);
    expect((await screen.findByRole("link", { name: "Reconnect" })).getAttribute("href")).toBe(
      "/api/google/connect",
    );
  });

  it("disconnects after confirming, moving focus to the new status", async () => {
    let connected = true;
    vi.stubGlobal("confirm", () => true);
    fakeApi({
      "GET /api/google": () => ({
        json: connected ? { connected: true, needsReconnect: false, connectedAt } : { connected: false },
      }),
      "DELETE /api/google": () => {
        connected = false;
        return { status: 204 };
      },
    });
    render(<Google />);
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    const connect = await screen.findByRole("link", { name: "Connect Google Calendar" });
    expect(document.activeElement).toBe(connect.parentElement);
  });

  it("shows an error loading the connection", async () => {
    fakeApi({ "GET /api/google": { status: 500, json: { error: "Something went wrong. Try again." } } });
    render(<Google />);
    expect((await screen.findByRole("alert")).textContent).toBe("Something went wrong. Try again.");
  });
});
