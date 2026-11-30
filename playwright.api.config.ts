import { defineConfig } from "@playwright/test";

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
  workers: 16,
  reporter: [
    ["dot"],
    ["html", { open: "never", outputFolder: `${reportRoot}/html` }],
  ],
  use: {
    trace: "retain-on-failure",
  },
  globalSetup: "./tests/shared/runtime-database.ts",
});
