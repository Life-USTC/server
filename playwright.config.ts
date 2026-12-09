import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";
const previewCommand = [
  "bun run preview --port 3100",
  `--var APP_PUBLIC_ORIGIN:${baseURL}`,
  "--var AUTH_SECRET:local-development-only",
  "--var METRICS_SECRET:local-metrics-workflow",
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
    command:
      process.env.PLAYWRIGHT_PREBUILT === "1"
        ? previewCommand
        : `bun run build && ${previewCommand}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    timeout: 180_000,
  },
});
