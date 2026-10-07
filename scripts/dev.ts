// Runs every app's dev server at once, and stops Postgres again on Ctrl-C.
// `pnpm dev` runs scripts/prepare.ts first.
import { execFileSync, spawn } from "node:child_process";

const apps = spawn("pnpm", ["--recursive", "--parallel", "run", "dev"], { stdio: "inherit" });

// Passed on rather than left to kill this process, so it outlives the apps
// and can stop Postgres after them.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => apps.kill(signal));
}

apps.on("exit", () => {
  execFileSync("docker", ["compose", "stop"], { stdio: "inherit" });
  process.exit(0);
});
