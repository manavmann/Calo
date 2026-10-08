// Builds the extension into dist/, ready to load unpacked:
//   pnpm --filter @calo/extension build
// With --zip it also packs dist/ for the Chrome Web Store, which needs
// CALO_ORIGIN set to the deployed Calo:
//   CALO_ORIGIN=https://calo.example pnpm --filter @calo/extension build --zip
import { execFileSync } from "node:child_process";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const CALO_ORIGIN = process.env.CALO_ORIGIN ?? "http://localhost:5173";
// Only the end-to-end test changes this, to point at its fake Canvas, and
// builds into its own --out directory, so dist/ is never a test build.
const CANVAS_ORIGIN = process.env.CANVAS_ORIGIN ?? "https://canvas.sfu.ca";
const zip = process.argv.includes("--zip");
const out = process.argv.find((arg) => arg.startsWith("--out="))?.slice("--out=".length) ?? "dist";

for (const [name, origin] of [["CALO_ORIGIN", CALO_ORIGIN], ["CANVAS_ORIGIN", CANVAS_ORIGIN]]) {
  if (URL.parse(origin!)?.origin !== origin) throw new Error(`${name} must be an origin, not ${origin}`);
}
if (zip && !CALO_ORIGIN.startsWith("https://")) {
  throw new Error("A store build needs CALO_ORIGIN set to the deployed https origin.");
}

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
rmSync(out, { recursive: true, force: true });

await build({
  entryPoints: ["src/background.ts", "src/popup.ts"],
  bundle: true,
  format: "esm",
  target: "chrome120",
  outdir: out,
  minify: zip,
  define: {
    CALO_ORIGIN: JSON.stringify(CALO_ORIGIN),
    CANVAS_ORIGIN: JSON.stringify(CANVAS_ORIGIN),
  },
});
cpSync("src/popup.html", `${out}/popup.html`);
for (const size of [16, 32, 48, 128]) {
  cpSync(`icons/${size}.png`, `${out}/icons/${size}.png`);
}

const icons = Object.fromEntries([16, 32, 48, 128].map((size) => [size, `icons/${size}.png`]));
const canvas = new URL(CANVAS_ORIGIN);
const manifest = {
  manifest_version: 3,
  name: "Calo",
  version,
  description: "Syncs your SFU Canvas deadlines to Calo, for Google, Apple and Notion Calendar.",
  icons,
  action: { default_popup: "popup.html", default_icon: icons },
  background: { service_worker: "background.js", type: "module" },
  // storage keeps the device token and feed URL; alarms runs the hourly sync.
  permissions: ["storage", "alarms"],
  // Canvas only. Calo's API answers CORS for the two routes the extension
  // calls, so it needs no permission. A pattern without a port matches any.
  host_permissions: [`${canvas.protocol}//${canvas.hostname}/*`],
};
writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n");

if (zip) {
  const file = `calo-extension-${version}.zip`;
  rmSync(file, { force: true });
  execFileSync("zip", ["-r", "-X", `../${file}`, "."], { cwd: out, stdio: "ignore" });
  console.log(`Packed ${file} for ${CALO_ORIGIN}`);
} else {
  console.log(`Built ${out}/ for ${CALO_ORIGIN}`);
}
