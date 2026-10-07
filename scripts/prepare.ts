// Gets a fresh clone ready to run: makes apps/api/.env if it's missing, starts
// Postgres, and brings its tables in line with the schema. Safe to run again.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const ENV = "apps/api/.env";

if (!existsSync(ENV)) {
  // A new key for this machine. The example leaves it blank so a key from a
  // committed file is never in use.
  const key = randomBytes(32).toString("hex");
  const example = readFileSync("apps/api/.env.example", "utf8");
  writeFileSync(ENV, example.replace(/^ENCRYPTION_KEY=$/m, `ENCRYPTION_KEY=${key}`));
  console.log(`Made ${ENV} from .env.example, with a new ENCRYPTION_KEY.`);
}

const run = (command: string, args: string[]) => execFileSync(command, args, { stdio: "inherit" });
run("docker", ["compose", "up", "--detach", "--wait"]);
run("pnpm", ["--filter", "@calo/api", "db:push"]);
