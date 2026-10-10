import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeApi } from "../test-api.ts";
import { Apple } from "./Apple.tsx";

describe("Apple Calendar", () => {
  it("makes the feed URL, focuses it, and offers it to Apple Calendar", async () => {
    let path: string | null = null;
    fakeApi({
      "GET /api/feed": () => ({ json: { path } }),
      "POST /api/feed": () => {
        path = "/f/abc123.ics";
        return { json: { path } };
      },
    });
    render(<Apple />);
    await userEvent.click(await screen.findByRole("button", { name: "Make my feed URL" }));
    const field = await screen.findByLabelText("Feed URL");
    expect((field as HTMLInputElement).value).toBe("http://localhost:3000/f/abc123.ics");
    expect(document.activeElement).toBe(field);
    expect(screen.getByRole("link", { name: "Open in Apple Calendar" }).getAttribute("href")).toBe(
      "webcal://localhost:3000/f/abc123.ics",
    );
  });

  it("copies the URL and says so", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    fakeApi({ "GET /api/feed": { json: { path: "/f/abc123.ics" } } });
    render(<Apple />);
    await userEvent.click(await screen.findByRole("button", { name: "Copy URL" }));
    expect(writeText).toHaveBeenCalledWith("http://localhost:3000/f/abc123.ics");
    expect(screen.getByRole("status").textContent).toBe("Copied to the clipboard.");
  });

  it("only replaces the URL once the student confirms", async () => {
    let path = "/f/old.ics";
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    fakeApi({
      "GET /api/feed": () => ({ json: { path } }),
      "POST /api/feed": () => {
        path = "/f/new.ics";
        return { json: { path } };
      },
    });
    render(<Apple />);
    const replace = await screen.findByRole("button", { name: "Make a new URL" });
    await userEvent.click(replace);
    expect((screen.getByLabelText("Feed URL") as HTMLInputElement).value).toContain("/f/old.ics");

    confirm.mockReturnValue(true);
    await userEvent.click(replace);
    await screen.findByDisplayValue("http://localhost:3000/f/new.ics");
  });
});
