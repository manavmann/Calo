import { defineConfig } from "vitest/config";

// `pnpm coverage`: every package's tests in one run, with line coverage for
// the source of core, the API and the web app. Each package has its own floor,
// so one well-tested package can't carry another. The floors are the measured
// numbers, rounded down; raise them as coverage goes up.
export default defineConfig({
  test: {
    projects: ["packages/core", "apps/api", "apps/web"],
    coverage: {
      provider: "v8",
      include: ["packages/core/src/**", "apps/api/src/**", "apps/web/src/**"],
      // Tests and the helpers only tests use. Config and generated files
      // (vitest/vite/drizzle configs, migrations, dist) are outside src/.
      exclude: [
        "**/*.test.{ts,tsx}",
        "apps/api/src/test-*.ts",
        "apps/api/src/fake-network.ts",
        "apps/web/src/test-*.ts",
      ],
      reporter: ["text", "text-summary"],
      // Line coverage as measured, rounded down (see the README). Falling
      // below any of these fails `pnpm coverage`, and so CI.
      thresholds: {
        lines: 92,
        "packages/core/src/**": { lines: 98 },
        "apps/api/src/**": { lines: 87 },
        "apps/web/src/**": { lines: 96 },
      },
    },
  },
});
