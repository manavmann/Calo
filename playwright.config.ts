import { defineConfig } from "@playwright/test";
import { API, API_ENV } from "./e2e/env.ts";

// Lets tests see the extension service worker's requests, to check what it
// sends Calo.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

export default defineConfig({
  testDir: "e2e",
  // One API and one database, shared by every test.
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  webServer: {
    command: "node apps/api/src/server.ts",
    url: `${API}/api/me`,
    env: API_ENV,
  },
});
