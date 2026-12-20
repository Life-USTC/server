import { defineConfig, devices } from "@playwright/test";

const port = process.env.PLAYWRIGHT_PORT ?? "3100";
if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65_535) {
  throw new Error("PLAYWRIGHT_PORT must be a decimal port from 1 to 65535");
}

const baseURL = `http://127.0.0.1:${port}`;
const previewCommand = [
  `bun run preview --port ${port}`,
  // Let the OS assign the inspector port when concurrent previews bind.
  "--inspector-port 0",
  "--test-scheduled",
  `--var APP_PUBLIC_ORIGIN:${baseURL}`,
  "--var AUTH_SECRET:life-ustc-local-playwright-tests-only",
  "--var PUBLICATION_INGESTION_SECRET:local-publication-workflow",
  "--persist-to .agent-work/playwright",
].join(" ");

// Native webServer and browser/request fixtures own the application and clients.
// https://playwright.dev/docs/test-webserver
export default defineConfig({
  testDir: "./tests/workflows",
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    extraHTTPHeaders: { origin: baseURL },
    trace: "retain-on-failure",
  },
  projects: [
    // Run calendar before the API workflows schedule exports for the same user.
    {
      name: "chromium",
      testMatch: "**/*.browser.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    { name: "api", testMatch: "**/*.api.spec.ts" },
    {
      name: "mobile",
      testMatch: "**/*.browser.spec.ts",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    command: [
      "bun scripts/check-playwright-database.ts",
      ...(process.env.PLAYWRIGHT_PREBUILT === "1" ? [] : ["bun run build"]),
      "node node_modules/wrangler/bin/wrangler.js d1 migrations apply OBSERVABILITY_DB --local --config wrangler.dev.jsonc --persist-to .agent-work/playwright",
      previewCommand,
    ].join(" && "),
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    timeout: 180_000,
  },
});
