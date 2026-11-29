import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { JSONReport, JSONReportSuite } from "@playwright/test/reporter";
import { testTags } from "./test-tags.ts";

type TestOwner = { name: string; tags: readonly string[] };

export function checkTestTags(tests: TestOwner[]) {
  if (!tests.length) throw new Error("No test combinations collected");
  const knownTags = new Set(testTags.map((tag) => tag.name));
  for (const test of tests) {
    if (
      test.tags.length !== 1 ||
      !/^@[A-Z][A-Za-z]+\/[A-Z][A-Za-z]+$/.test(test.tags[0])
    ) {
      throw new Error(`${test.name}: expected exactly one @Domain/Method tag`);
    }
    if (!knownTags.has(test.tags[0]))
      throw new Error(`${test.name}: unknown test tag ${test.tags[0]}`);
  }
}

function playwrightInventory(
  report: Pick<JSONReport, "suites" | "errors">,
  engine: "http" | "browser",
): TestOwner[] {
  if (report.errors.length) throw new Error(`${engine} collection failed`);
  const tests: TestOwner[] = [];
  function visit(suite: JSONReportSuite) {
    for (const spec of suite.specs) {
      for (const test of spec.tests) {
        if (test.expectedStatus === "skipped") continue;
        tests.push({
          name: `${spec.file}: ${spec.title}`,
          tags: spec.tags.map((tag) => `@${tag}`),
        });
      }
    }
    for (const child of suite.suites ?? []) visit(child);
  }
  for (const suite of report.suites) visit(suite);
  return tests;
}

if (import.meta.main) {
  const tests: TestOwner[] = [];
  async function integrationInventory() {
    const { createVitest } = await import("vitest/node");
    const vitest = await createVitest({
      config: "vitest.integration.config.ts",
      watch: false,
      // Discovery needs declarations only. Execution still validates database roles.
      globalSetup: [],
      // Bound declaration collection independently of CI test execution.
      fileParallelism: true,
      maxWorkers: 4,
    });
    try {
      const { testModules, unhandledErrors } = await vitest.collect(undefined, {
        staticParse: false,
      });
      if (unhandledErrors.length)
        throw new AggregateError(
          unhandledErrors,
          "Integration collection failed",
        );
      for (const module of testModules) {
        for (const suite of [module, ...module.children.allSuites()]) {
          if (suite.errors().length)
            throw new AggregateError(
              suite.errors(),
              "Integration collection failed",
            );
        }
        for (const test of module.children.allTests()) {
          if (test.options.mode === "skip" || test.options.mode === "todo")
            continue;
          tests.push({
            name: `${module.moduleId}: ${test.fullName}`,
            tags: test.options.tags ?? [],
          });
        }
      }
    } finally {
      await vitest.close();
    }
  }
  await Promise.all([
    integrationInventory(),
    ...(
      [
        ["http", ["--config=playwright.api.config.ts"]],
        ["browser", ["--project=chromium", "--project=mobile-chrome"]],
      ] as const
    ).map(async ([engine, args]) => {
      const output = join(
        process.env.RUNNER_TEMP ?? process.env.TMPDIR ?? ".",
        `test-inventory-${engine}.json`,
      );
      await promisify(execFile)(
        "bunx",
        ["playwright", "test", ...args, "--list", "--reporter=json"],
        {
          env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: output },
          maxBuffer: 16 * 1024 * 1024,
        },
      );
      const report = JSON.parse(readFileSync(output, "utf8")) as JSONReport;
      tests.push(...playwrightInventory(report, engine));
    }),
  ]);
  checkTestTags(tests);
  console.log(`Validated ownership tags for ${tests.length} test cases`);
}
