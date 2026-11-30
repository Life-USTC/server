import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import type { JsonTestResults } from "vitest/node";
import { graphqlSchemaSdl } from "@/lib/graphql/resources";
import { readSpecification } from "../../../../scripts/specifications/yaml";

it("graphql.schema-change-review", { timeout: 30_000 }, async () => {
  const workflow = await readSpecification<{
    on: { pull_request: { types: string[] } };
    jobs: {
      "breaking-changes": {
        steps: Array<{
          name: string;
          if?: string;
          run?: string;
          env?: Record<string, string>;
        }>;
      };
    };
  }>(".github/workflows/graphql-compatibility.yml");
  expect(workflow.on.pull_request.types).toEqual(
    expect.arrayContaining(["labeled", "unlabeled", "synchronize"]),
  );
  const steps = workflow.jobs["breaking-changes"].steps;
  const checks = steps.filter((step) => step.run?.includes("bunx vitest"));
  expect(checks).toHaveLength(1);
  const [check] = checks;
  expect(check.if).toBeUndefined();
  expect(check.run).toBe(
    "bunx vitest run tests/unit/lib/graphql/graphql-schema-snapshot.test.ts",
  );
  expect(check.env).toEqual({
    GRAPHQL_SCHEMA_BASE_REF: "origin/$" + "{{ github.base_ref }}",
    GRAPHQL_SCHEMA_SKIP_BASE_COMPATIBILITY:
      "$" +
      "{{ contains(github.event.pull_request.labels.*.name, 'graphql-breaking-approved') }}",
  });

  // Execute the actual snapshot/gate test against isolated Git base fixtures.
  const fixture = mkdtempSync(join(tmpdir(), "graphql-review-fixture-"));
  const root = fileURLToPath(new URL("../../../../", import.meta.url));
  const require = createRequire(import.meta.url);
  const vitestPackage = dirname(require.resolve("vitest/package.json"));
  const cli = join(vitestPackage, "vitest.mjs");
  const testPath = "tests/unit/lib/graphql/graphql-schema-snapshot.test.ts";
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", fixture, ...args], { stdio: "pipe" });
  try {
    execFileSync("git", ["init", "--quiet", fixture], { stdio: "pipe" });
    mkdirSync(join(fixture, "docs/graphql"), { recursive: true });
    const setup = join(fixture, "current-schema-drift.ts");
    writeFileSync(
      setup,
      `vi.mock("@/lib/graphql/resources", () => ({ graphqlSchemaSdl: "type Query { intentionalDrift: String }" }));\n`,
    );
    const breaking = graphqlSchemaSdl.replace(
      "type Query {",
      "type Query {\n  removedBeforeReview: String",
    );
    const dangerous = graphqlSchemaSdl.replace(
      "pageSize: Int = 20",
      "pageSize: Int = 19",
    );
    const projects = (
      [
        ["compatible", graphqlSchemaSdl, false],
        ["breaking", breaking, false],
        ["dangerous", dangerous, false],
        ["approved", dangerous, true],
        ["drift", graphqlSchemaSdl, true],
      ] as const
    ).map(([name, sdl, approved]) => {
      writeFileSync(join(fixture, "docs/graphql/schema.graphql"), sdl);
      git("add", "docs/graphql/schema.graphql");
      git(
        "-c",
        "user.name=GraphQL Fixture",
        "-c",
        "user.email=fixture@example.test",
        "commit",
        "--allow-empty",
        "-qm",
        "Base schema fixture",
      );
      git("branch", name);
      return {
        extends: true,
        test: {
          name,
          env: {
            GIT_DIR: join(fixture, ".git"),
            GRAPHQL_SCHEMA_BASE_REF: name,
            GRAPHQL_SCHEMA_SKIP_BASE_COMPATIBILITY: String(approved),
          },
          setupFiles: name === "drift" ? [setup] : [],
        },
      };
    });
    const config = join(fixture, "vitest.config.mts");
    writeFileSync(
      config,
      `import base from ${JSON.stringify(join(root, "vitest.config.ts"))};\nexport default { ...base, test: { ...base.test, include: [${JSON.stringify(testPath)}], projects: ${JSON.stringify(projects)} } };\n`,
    );
    const reportPath = join(fixture, "results.json");
    // One native invocation keeps each environment and mock isolated.
    const result = spawnSync(
      process.execPath,
      [
        cli,
        "run",
        testPath,
        "--config",
        config,
        "--reporter=default",
        "--reporter=json",
        "--outputFile",
        reportPath,
      ],
      { cwd: root, env: process.env, encoding: "utf8", timeout: 20_000 },
    );
    if (result.error) throw result.error;
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(1);
    const report = JSON.parse(
      readFileSync(reportPath, "utf8"),
    ) as JsonTestResults;
    expect(report.testResults).toHaveLength(projects.length);
    expect(
      report.testResults.filter((file) => file.status === "passed"),
    ).toHaveLength(2);
    const failures = report.testResults.flatMap((file) =>
      file.assertionResults.filter(
        (assertion) => assertion.status === "failed",
      ),
    );
    expect(failures.map((assertion) => assertion.title).sort()).toEqual([
      "does not break the configured base schema",
      "does not break the configured base schema",
      "graphql.schema-evolution",
    ]);
    const messages = failures.map((assertion) =>
      (assertion.failureMessages ?? []).join("\n"),
    );
    for (const expected of ["removedBeforeReview", "pageSize"])
      expect(messages).toEqual(
        expect.arrayContaining([expect.stringContaining(expected)]),
      );
    expect(`${result.stdout}\n${result.stderr}`).toContain("intentionalDrift");
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
