import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi } from "../test-api.ts";
import { Notion } from "./Notion.tsx";

describe("Notion Calendar", () => {
  it("sends the student to connect Google Calendar first", async () => {
    fakeApi({ "GET /api/google": { json: { connected: false } } });
    render(<Notion />);
    expect((await screen.findByRole("link", { name: "connect Google Calendar" })).getAttribute("href")).toBe("/google");
  });

  it("confirms Google is connected, so there's nothing else to connect", async () => {
    fakeApi({
      "GET /api/google": { json: { connected: true, needsReconnect: false, connectedAt: "2026-12-01T10:00:00Z" } },
    });
    render(<Notion />);
    expect(await screen.findByText("Google Calendar is connected.")).toBeTruthy();
  });
});
