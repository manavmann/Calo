import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Each test starts on a blank page at "/", with the real fetch and friends.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  document.title = "";
});
