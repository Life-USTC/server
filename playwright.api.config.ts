import { setDefaultResultOrder } from "node:dns";
import { defineConfig } from "@playwright/test";

setDefaultResultOrder("ipv4first");

const reportRoot = process.env.E2E_REPORT_ROOT ?? "playwright-report";

/** REST contract tests — no browser, request fixture only. */
export default defineConfig({
  testDir: "./tests/integration/rest",
  testMatch: ["**/*.test.ts", "**/test.ts"],
  outputDir: `${reportRoot}/api-results`,
  preserveOutput: "failures-only",
  captureGitInfo: { commit: false, diff: false },
  fullyParallel: true,
  forbidOnly: true,
  // Preserve deterministic failures; each case owns its runtime lifecycle.
  retries: 0,
  workers: 1,
  reporter: [
    ...(process.env.CI_PROFILE_DIR
      ? [["./tests/ci/profile-reporter.mjs"] as [string]]
      : []),
    ...(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE ? [["json"] as [string]] : []),
    ["dot"],
    ["html", { open: "never", outputFolder: `${reportRoot}/html` }],
  ],
  use: {
    trace: "retain-on-failure",
  },
  globalSetup: "./tests/shared/runtime-database.ts",
});
