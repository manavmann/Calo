import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recreateDatabase } from "../apps/api/src/test-db.ts";
import { API, API_ENV, CANVAS } from "./env.ts";

// A fresh database, the web app built for the API to serve, and the extension
// built for this run's API and fake Canvas. The extension's directory reaches
// the tests through the environment.
export default async function globalSetup() {
  await recreateDatabase(API_ENV.DATABASE_URL);
  execFileSync("pnpm", ["--filter", "@calo/web", "build"], { stdio: "ignore" });
  const out = mkdtempSync(join(tmpdir(), "calo-extension-"));
  execFileSync(process.execPath, ["build.ts", `--out=${out}`], {
    cwd: "apps/extension",
    env: { ...process.env, CALO_ORIGIN: API, CANVAS_ORIGIN: CANVAS },
    stdio: "ignore",
  });
  process.env.EXTENSION_DIR = out;
}
