import { readFile, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

export default class BrowserShardReporter implements Reporter {
  private readonly timings = new Map<string, number>();
  private readonly starts = new Map<string, number>();

  async preprocess({
    config,
    suite,
    testRun,
  }: Parameters<NonNullable<Reporter["preprocess"]>>[0]) {
    const input = process.env.E2E_TIMINGS_INPUT;
    const shard = config.shard;
    if (!input || !shard) return;

    // An absent or invalid optional cache leaves Playwright's native sharding active.
    const history: unknown = await readFile(input, "utf8")
      .then((text) => JSON.parse(text))
      .catch(() => undefined);
    if (!history || typeof history !== "object" || Array.isArray(history))
      return;

    const tests = suite.allTests();
    const weights = new Map(
      Object.entries(history).filter(
        ([, duration]) =>
          typeof duration === "number" &&
          Number.isFinite(duration) &&
          duration > 0,
      ),
    );
    const known = tests
      .map((test) => weights.get(test.id))
      .filter((duration): duration is number => duration !== undefined)
      .sort((a, b) => a - b);
    if (known.length === 0) return;
    const defaultWeight = known[Math.floor(known.length / 2)];

    // Keep file suites together, including tests whose serial order matters.
    const files = new Map<string, { tests: TestCase[]; duration: number }>();
    for (const test of tests) {
      const file = test.location.file;
      const group = files.get(file) ?? { tests: [], duration: 0 };
      group.tests.push(test);
      group.duration += weights.get(test.id) ?? defaultWeight;
      files.set(file, group);
    }
    if (files.size < shard.total) return;

    const bins = Array.from({ length: shard.total }, () => ({
      tests: new Set<TestCase>(),
      duration: 0,
    }));
    for (const [, group] of [...files].sort(
      ([fileA, a], [fileB, b]) =>
        b.duration - a.duration || fileA.localeCompare(fileB),
    )) {
      const bin = bins.reduce((lightest, next) =>
        next.duration < lightest.duration ? next : lightest,
      );
      bin.duration += group.duration;
      for (const test of group.tests) bin.tests.add(test);
    }

    const selected = bins[shard.current - 1].tests;
    testRun.skipSharding();
    for (const test of tests) {
      if (!selected.has(test)) testRun.exclude(test);
    }
    console.log(
      `Browser shard ${shard.current}/${shard.total}: ${selected.size} tests, estimated ${Math.round(bins[shard.current - 1].duration / 1000)} test-seconds`,
    );
  }

  onTestBegin(test: TestCase) {
    this.starts.set(test.id, performance.now());
  }

  onTestEnd(test: TestCase, result: TestResult) {
    const started = this.starts.get(test.id);
    this.starts.delete(test.id);
    if (
      result.status === "passed" &&
      result.retry === 0 &&
      started !== undefined
    ) {
      // TestResult.duration excludes fixtures with their own timeout and teardown.
      // Balance the full time a worker occupies, including startup and cleanup.
      this.timings.set(test.id, performance.now() - started);
    }
  }

  async onEnd() {
    const output = process.env.E2E_TIMINGS_OUTPUT;
    if (output) {
      await writeFile(output, JSON.stringify(Object.fromEntries(this.timings)));
    }
  }
}
