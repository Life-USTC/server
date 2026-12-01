import { setDefaultResultOrder } from "node:dns";
import { defineConfig, devices } from "@playwright/test";

setDefaultResultOrder("ipv4first");

const reportRoot = process.env.E2E_REPORT_ROOT ?? "playwright-report";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: [
    "src/app/**/*.spec.ts",
    "src/app/**/*.test.ts",
    "src/app/**/test.ts",
  ],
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
    ["dot"],
    ["html", { open: "never", outputFolder: `${reportRoot}/html` }],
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
