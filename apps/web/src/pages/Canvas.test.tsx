import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeApi } from "../test-api.ts";
import { Canvas } from "./Canvas.tsx";

const connectedAt = "2026-12-01T10:00:00Z";

describe("Canvas", () => {
  it("makes a pairing code, announces it without reading it out, and copies it", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    fakeApi({
      "GET /api/canvas/connection": { json: { connected: false } },
      "POST /api/extension/pairing-code": {
        json: { code: "pairing-code-123", expiresAt: "2026-12-10T02:10:00Z" },
      },
    });
    render(<Canvas />);
    await screen.findByText(/Not connected/);
    const status = screen.getByText((_, el) => el?.getAttribute("role") === "status" && el.tagName === "P");
    expect(status.textContent).toBe("");

    await userEvent.click(screen.getByRole("button", { name: "Make a pairing code" }));
    expect(await screen.findByText("pairing-code-123")).toBeTruthy();
    expect(status.textContent).toMatch(/^Code ready\. It works once, until /);
    expect(status.textContent).not.toContain("pairing-code-123");

    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("pairing-code-123");
    expect(status.textContent).toMatch(/^Copied\. /);
    expect(screen.getByRole("button", { name: "Make a new code" })).toBeTruthy();
  });

  it("connects with an access token, clearing the field", async () => {
    let connected = false;
    const requests = fakeApi({
      "GET /api/canvas/connection": () => ({
        json: connected ? { connected: true, method: "token", connectedAt } : { connected: false },
      }),
      "PUT /api/canvas/connection/token": () => {
        connected = true;
        return { json: { connected: true, method: "token", connectedAt } };
      },
    });
    render(<Canvas />);
    const field = await screen.findByLabelText("Canvas access token");
    await userEvent.type(field, "  1234~secret  {Enter}");
    expect(await screen.findByText(/Connected with an access token since/)).toBeTruthy();
    expect(requests.find(({ method }) => method === "PUT")!.body).toEqual({ token: "  1234~secret  " });
    expect((field as HTMLInputElement).value).toBe("");
  });

  it("ties an error to the field it's about, and announces it", async () => {
    fakeApi({
      "GET /api/canvas/connection": { json: { connected: false } },
      "PUT /api/canvas/connection/feed": { status: 400, json: { error: "That isn't a canvas.sfu.ca calendar feed URL." } },
    });
    render(<Canvas />);
    const field = await screen.findByLabelText("Canvas calendar feed URL");
    await userEvent.type(field, "https://example.com/feed.ics");
    const form = field.closest("form")!;
    await userEvent.click(within(form).getByRole("button", { name: "Connect" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("That isn't a canvas.sfu.ca calendar feed URL.");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toBe(alert.id);
  });

  it("doesn't send an empty field", async () => {
    const requests = fakeApi({ "GET /api/canvas/connection": { json: { connected: false } } });
    render(<Canvas />);
    const field = await screen.findByLabelText("Canvas access token");
    const button = within(field.closest("form")!).getByRole("button", { name: "Connect" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(button);
    expect(requests).toHaveLength(1);
  });

  it("disconnects after confirming, moving focus to the new status", async () => {
    let connected = true;
    vi.stubGlobal("confirm", () => true);
    fakeApi({
      "GET /api/canvas/connection": () => ({
        json: connected ? { connected: true, method: "extension", connectedAt } : { connected: false },
      }),
      "DELETE /api/canvas/connection": () => {
        connected = false;
        return { status: 204 };
      },
    });
    render(<Canvas />);
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText(/Not connected/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByText(/Not connected/).parentElement);
  });

  it("keeps the connection if the student cancels", async () => {
    vi.stubGlobal("confirm", () => false);
    const requests = fakeApi({
      "GET /api/canvas/connection": { json: { connected: true, method: "feed", connectedAt } },
    });
    render(<Canvas />);
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(screen.getByText(/Connected with a calendar feed URL/)).toBeTruthy();
    expect(requests).toHaveLength(1);
  });
});
