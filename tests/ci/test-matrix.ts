import { execFile } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import type { JSONReport, JSONReportSuite } from "@playwright/test/reporter";
import { testTags } from "./test-tags.ts";

const ENGINES = ["integration", "http", "browser"] as const;
type Engine = (typeof ENGINES)[number];
export type TestOwner = {
  name: string;
  file: string;
  tags: readonly string[];
  engine: Engine;
  selector?: string;
};
// Pool features by engine so small domains share setup and slow domains cannot
// serialize three suites. Playwright shards individual cases; Vitest shards files.
const CASES_PER_SHARD: Record<Engine, number> = {
  integration: 600,
  http: 600,
  browser: 550,
};

export function testMatrix(tests: TestOwner[]) {
  const knownTags = new Set(testTags.map((tag) => tag.name));
  const counts: Record<Engine, number> = {
    integration: 0,
    http: 0,
    browser: 0,
  };
  const integrationFiles = new Set<string>();
  for (const test of tests) {
    if (
      test.tags.length !== 1 ||
      !/^@[A-Z][A-Za-z]+\/[A-Z][A-Za-z]+$/.test(test.tags[0])
    ) {
      throw new Error(`${test.name}: expected exactly one @Domain/Method tag`);
    }
    const tag = test.tags[0];
    if (!knownTags.has(tag))
      throw new Error(`${test.name}: unknown test tag ${tag}`);
    if (test.engine === "integration" && !test.file)
      throw new Error(`${test.name}: missing integration file`);
    if (test.engine === "integration") integrationFiles.add(test.file);
    counts[test.engine] += 1;
  }
  if (!tests.length) throw new Error("No test combinations collected");
  // Browser shards take longest; admit them first if the pool has fewer slots.
  const include = [...ENGINES].reverse().flatMap((engine) => {
    const count = Math.min(
      Math.ceil(counts[engine] / CASES_PER_SHARD[engine]),
      engine === "integration" ? integrationFiles.size : Infinity,
    );
    return Array.from({ length: count }, (_, index) => ({
      name: `${engine}-${index + 1}`,
      engine,
      shard: `${index + 1}/${count}`,
    }));
  });
  if (include.length > 256)
    throw new Error("Test combinations exceed the CI matrix limit");
  return { include };
}

export function playwrightInventory(
  report: Pick<JSONReport, "suites" | "errors">,
  engine: "http" | "browser",
): TestOwner[] {
  if (report.errors.length) throw new Error(`${engine} collection failed`);
  const tests: TestOwner[] = [];
  function visit(suite: JSONReportSuite, titles: string[]) {
    for (const spec of suite.specs) {
      for (const test of spec.tests) {
        if (test.expectedStatus === "skipped") continue;
        tests.push({
          name: `${spec.file}: ${spec.title}`,
          file: spec.file,
          tags: spec.tags.map((tag) => `@${tag}`),
          engine,
          selector: `[${test.projectName}] › ${spec.file} › ${[...titles, spec.title].join(" › ")}`,
        });
      }
    }
    for (const child of suite.suites ?? [])
      visit(child, [...titles, child.title]);
  }
  for (const suite of report.suites) visit(suite, []);
  return tests;
}

// Spread consecutive cases from a slow file across jobs instead of keeping
// contiguous native shards together. Native test lists still select each case.
export function selectPlaywrightTests(
  tests: TestOwner[],
  job: { engine: "http" | "browser"; shard: string },
) {
  const [index, total] = job.shard.split("/").map(Number);
  return tests
    .filter((test) => test.engine === job.engine)
    .filter((_, position) => position % total === index - 1);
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
      // Collection executes declarations only; test execution stays serial per job.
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
            file: relative(process.cwd(), module.moduleId),
            tags: test.options.tags ?? [],
            engine: "integration",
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
  const matrix = testMatrix(tests);
  const directory = join(".svelte-kit", "test-shards");
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  for (const job of matrix.include) {
    if (job.engine === "integration") continue;
    const selected = selectPlaywrightTests(tests, {
      engine: job.engine,
      shard: job.shard,
    });
    const selectors = selected.map((test) => {
      if (!test.selector)
        throw new Error(`${test.name}: missing native selector`);
      return test.selector;
    });
    writeFileSync(
      join(directory, `${job.name}.json`),
      JSON.stringify({ engine: job.engine, selectors }),
    );
  }
  if (!process.env.GITHUB_OUTPUT) throw new Error("GITHUB_OUTPUT is required");
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `matrix=${JSON.stringify(matrix)}\n`,
  );
  const combinations = new Set(tests.flatMap((test) => test.tags)).size;
  const summary = `${tests.length} tests in ${combinations} domain / method combinations across ${matrix.include.length} engine shards`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `${summary}\n\n| Job | Engine | Shard |\n| --- | --- | --- |\n${matrix.include
        .map((job) => `| ${job.name} | ${job.engine} | ${job.shard} |`)
        .join("\n")}\n`,
    );
}
