// The end-to-end run's own API, database and fake Canvas, apart from dev's.
export const API = "http://localhost:3100";
// A different host from the API, so the extension's calls to Calo are real
// cross-origin requests, as they are in production.
export const CANVAS = "http://127.0.0.1:4010";

/** What the API is started with (see playwright.config.ts), and the dev scripts run with. */
export const API_ENV = {
  DATABASE_URL: "postgres://calo:calo@localhost:5432/calo_e2e_test",
  ENCRYPTION_KEY: "0123456789abcdef".repeat(4),
  GOOGLE_CLIENT_ID: "e2e-client-id",
  GOOGLE_CLIENT_SECRET: "e2e-client-secret",
  APP_ORIGIN: API,
  PORT: new URL(API).port,
};
