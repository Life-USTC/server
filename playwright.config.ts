import { setDefaultResultOrder } from "node:dns";
import { defineConfig, devices } from "@playwright/test";

setDefaultResultOrder("ipv4first");

const reportRoot = process.env.E2E_REPORT_ROOT ?? "playwright-report";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: ["pages/**/*.spec.ts", "pages/**/*.test.ts", "pages/**/test.ts"],
  outputDir: `${reportRoot}/e2e-results`,
  preserveOutput: "failures-only",
  captureGitInfo: { commit: false, diff: false },
  fullyParallel: true,
  forbidOnly: true,
  failOnFlakyTests: true,
  // Preserve deterministic failures; each case owns its runtime lifecycle.
  retries: 0,
  // Bound per-runner resource use independently of test-state isolation.
  workers: 1,
  reporter: [
    ...(process.env.CI_PROFILE_DIR
      ? [["./tests/ci/profile-reporter.mjs"] as [string]]
      : []),
    ...(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE ? [["json"] as [string]] : []),
    ["dot"],
    ["html", { open: "never", outputFolder: `${reportRoot}/html` }],
    ...(process.env.E2E_TIMINGS_INPUT || process.env.E2E_TIMINGS_OUTPUT
      ? [["./tests/ci/browser-shard-reporter.ts"] as [string]]
      : []),
  ],
  use: {
    launchOptions: {
      args: ["--host-resolver-rules=MAP localhost 127.0.0.1"],
    },
    trace: "retain-on-failure",
    screenshot: { mode: "only-on-failure", fullPage: true },
  },
  globalSetup: "./tests/shared/runtime-database.ts",
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 7"] },
      testMatch: ["mobile-pages/**/*.spec.ts"],
    },
  ],
});
