import { StrictMode } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "./App.tsx";
import { fakeApi } from "./test-api.ts";

const dashboard = {
  canvas: null,
  google: null,
  lastSync: null,
  eventCount: 0,
  totals: { students: 1, courses: 0, syncs: 0 },
};

describe("App", () => {
  it("shows sign-in when there's no session, with what went wrong at Google", async () => {
    window.history.replaceState(null, "", "/?error=unverified");
    fakeApi({ "GET /api/me": { status: 401, json: { error: "unauthorized" } } });
    render(<App />);
    expect(await screen.findByRole("link", { name: "Sign in with Google" })).toHaveProperty(
      "href",
      "http://localhost:3000/api/auth/google",
    );
    expect(screen.getByText(/hasn't verified that account's email/)).toBeTruthy();
    expect(document.title).toBe("Sign in · Calo");
  });

  it("shows the signed-in student's email and the page for the path", async () => {
    window.history.replaceState(null, "", "/notion");
    fakeApi({
      "GET /api/me": { json: { id: "u1", email: "student@sfu.ca" } },
      "GET /api/google": { json: { connected: false } },
    });
    render(<App />);
    expect(await screen.findByText("student@sfu.ca")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Notion Calendar" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Notion Calendar" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });

  it("moves between pages without a reload, focusing and titling the new one", async () => {
    fakeApi({
      "GET /api/me": { json: { id: "u1", email: "student@sfu.ca" } },
      "GET /api/dashboard": { json: dashboard },
      "GET /api/google": { json: { connected: false } },
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    // A real page load: focus isn't moved.
    expect(document.activeElement).toBe(document.body);

    const nav = screen.getByRole("navigation");
    await userEvent.click(within(nav).getByRole("link", { name: "Google Calendar" }));
    const heading = await screen.findByRole("heading", { name: "Google Calendar" });
    expect(window.location.pathname).toBe("/google");
    expect(document.activeElement).toBe(heading);
    expect(document.title).toBe("Google Calendar · Calo");
    expect(within(nav).getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBe(
      null,
    );

    // Back goes back, as with real pages.
    window.history.back();
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeTruthy();
  });

  // StrictMode runs effects twice, as the dev server does.
  it("leaves focus alone on the first page, even under StrictMode", async () => {
    fakeApi({
      "GET /api/me": { json: { id: "u1", email: "student@sfu.ca" } },
      "GET /api/dashboard": { json: dashboard },
    });
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    await screen.findByRole("heading", { name: "Dashboard" });
    expect(document.activeElement).toBe(document.body);
  });

  it("leaves a modified click to the browser, for opening in a new tab", async () => {
    fakeApi({
      "GET /api/me": { json: { id: "u1", email: "student@sfu.ca" } },
      "GET /api/dashboard": { json: dashboard },
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    // Runs after the app's own handler: records whether the app took the
    // click over, then stops jsdom trying to navigate.
    let takenOver: boolean | undefined;
    const record = (event: MouseEvent) => {
      takenOver = event.defaultPrevented;
      event.preventDefault();
    };
    window.addEventListener("click", record);
    screen
      .getByRole("link", { name: "Canvas" })
      .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
    window.removeEventListener("click", record);
    expect(takenOver).toBe(false);
    expect(window.location.pathname).toBe("/");
  });

  it("shows the privacy policy without waiting for a session", async () => {
    window.history.replaceState(null, "", "/privacy");
    fakeApi({ "GET /api/me": () => new Promise(() => {}) });
    render(<App />);
    expect(screen.getByRole("heading", { name: "Privacy policy" })).toBeTruthy();
    expect(screen.getByText(/never sends Calo your feed URL/)).toBeTruthy();
    expect(document.title).toBe("Privacy policy · Calo");
  });

  it("says so for a path with no page", async () => {
    window.history.replaceState(null, "", "/nope");
    fakeApi({ "GET /api/me": { json: { id: "u1", email: "student@sfu.ca" } } });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
  });
});
