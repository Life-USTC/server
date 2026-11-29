import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { JSONReport, JSONReportSuite } from "@playwright/test/reporter";
import { testTags } from "./test-tags.ts";

const ENGINES = ["integration", "http", "browser"] as const;
type Engine = (typeof ENGINES)[number];
export type TestOwner = {
  name: string;
  file: string;
  tags: readonly string[];
  engine: Engine;
};
type Group = {
  domain: string;
  tags: Set<string>;
  integrationFiles: Set<string>;
  counts: Record<Engine, number>;
};

// Relative case costs prioritize heavier features when runner slots are limited.
const ENGINE_WEIGHT: Record<Engine, number> = {
  integration: 1,
  http: 3,
  browser: 4,
};
// Keep cheap suites together to amortize runner setup and cache downloads.
const CASES_PER_SHARD = 120;

export function testMatrix(tests: TestOwner[]) {
  const knownTags = new Set(testTags.map((tag) => tag.name));
  const groups = new Map<string, Group>();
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
    const domain = tag.slice(1, tag.indexOf("/"));
    const group = groups.get(domain) ?? {
      domain,
      tags: new Set<string>(),
      integrationFiles: new Set<string>(),
      counts: { integration: 0, http: 0, browser: 0 },
    };
    group.tags.add(tag);
    group.counts[test.engine] += 1;
    if (test.engine === "integration") {
      if (!test.file) throw new Error(`${test.name}: missing integration file`);
      group.integrationFiles.add(test.file);
    }
    groups.set(domain, group);
  }
  if (!groups.size) throw new Error("No test combinations collected");
  const weight = (group: Group) =>
    ENGINES.reduce(
      (sum, engine) => sum + group.counts[engine] * ENGINE_WEIGHT[engine],
      0,
    );
  const include = [...groups.values()]
    .sort((a, b) => weight(b) - weight(a) || a.domain.localeCompare(b.domain))
    .flatMap((group) => {
      const available = ENGINES.filter((engine) => group.counts[engine] > 0);
      const job = (engines: Engine[], suffix = "", shard = "1/1") => ({
        name: suffix ? `${group.domain}-${suffix}` : group.domain,
        tags: [...group.tags].toSorted().join(" || "),
        grep: `@${group.domain}/`,
        integration: engines.includes("integration"),
        integrationFiles: engines.includes("integration")
          ? [...group.integrationFiles]
          : [],
        http: engines.includes("http"),
        browser: engines.includes("browser"),
        shard,
      });
      const shards = {
        http: Math.ceil(group.counts.http / CASES_PER_SHARD),
        browser: Math.ceil(group.counts.browser / CASES_PER_SHARD),
      };
      if (shards.http <= 1 && shards.browser <= 1) return [job(available)];
      const contracts = available.filter(
        (engine) =>
          engine === "integration" || (engine === "http" && shards.http <= 1),
      );
      return [
        ...(contracts.length ? [job(contracts, "contracts")] : []),
        ...(["http", "browser"] as const).flatMap((engine) => {
          const count = shards[engine];
          if (engine === "http" && count <= 1) return [];
          return Array.from({ length: count }, (_, index) =>
            job([engine], `${engine}-${index + 1}`, `${index + 1}/${count}`),
          );
        }),
      ];
    });
  if (include.length > 256)
    throw new Error("Test combinations exceed the CI matrix limit");
  return { include };
}

if (import.meta.main) {
  const tests: TestOwner[] = [];
  const { createVitest } = await import("vitest/node");
  const vitest = await createVitest({
    config: "vitest.integration.config.ts",
    watch: false,
    // Discovery needs declarations only. Execution still validates database roles.
    globalSetup: [],
    // Collection executes declarations only; test execution stays serial per job.
    fileParallelism: true,
    maxWorkers: 2,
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
  for (const [engine, args] of [
    ["http", ["--config=playwright.api.config.ts"]],
    ["browser", ["--project=chromium", "--project=mobile-chrome"]],
  ] as const) {
    const output = join(
      process.env.RUNNER_TEMP ?? process.env.TMPDIR ?? ".",
      `test-inventory-${engine}.json`,
    );
    execFileSync(
      "bunx",
      ["playwright", "test", ...args, "--list", "--reporter=json"],
      {
        env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: output },
        stdio: "inherit",
      },
    );
    const report = JSON.parse(readFileSync(output, "utf8")) as JSONReport;
    if (report.errors.length) throw new Error(`${engine} collection failed`);
    function visit(suite: JSONReportSuite) {
      for (const spec of suite.specs) {
        for (const test of spec.tests) {
          if (test.expectedStatus === "skipped") continue;
          tests.push({
            name: `${spec.file}: ${spec.title}`,
            file: spec.file,
            tags: spec.tags.map((tag) => `@${tag}`),
            engine,
          });
        }
      }
      for (const child of suite.suites ?? []) visit(child);
    }
    for (const suite of report.suites) visit(suite);
  }
  const matrix = testMatrix(tests);
  if (!process.env.GITHUB_OUTPUT) throw new Error("GITHUB_OUTPUT is required");
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `matrix=${JSON.stringify(matrix)}\n`,
  );
  const combinations = new Set(tests.flatMap((test) => test.tags)).size;
  const summary = `${tests.length} tests in ${combinations} domain / method combinations across ${matrix.include.length} feature jobs`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `${summary}\n\n| Job | Integration | HTTP shard | Browser shard |\n| --- | --- | --- | --- |\n${matrix.include
        .map(
          (job) =>
            `| ${job.name} | ${job.integration ? "yes" : "—"} | ${job.http ? job.shard : "—"} | ${job.browser ? job.shard : "—"} |`,
        )
        .join("\n")}\n`,
    );
}
