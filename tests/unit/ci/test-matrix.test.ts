import { describe, expect, it } from "vitest";
import { testMatrix } from "../../ci/test-matrix";

const owner = (
  tag: string,
  engine: "integration" | "http" | "browser",
  file = "case.ts",
) => ({
  name: `${tag} ${engine} ${file}`,
  file,
  tags: [tag],
  engine,
});

describe("feature CI matrix", () => {
  it("collects a feature's methods and files into one job", () => {
    expect(
      testMatrix([
        owner("@Homework/MCP", "integration", "tests/integration/a.test.ts"),
        owner("@Homework/MCP", "integration", "tests/integration/a.test.ts"),
        owner("@Homework/REST", "integration", "tests/integration/b.test.ts"),
        owner("@Homework/MCP", "http"),
        owner("@Homework/Web", "browser"),
      ]),
    ).toEqual({
      include: [
        {
          name: "Homework",
          tags: "@Homework/MCP || @Homework/REST || @Homework/Web",
          grep: "@Homework/",
          integration: true,
          integrationFiles: [
            "tests/integration/a.test.ts",
            "tests/integration/b.test.ts",
          ],
          http: true,
          browser: true,
          shard: "1/1",
        },
      ],
    });
  });

  it("gives every feature its own job, longest first, then by name", () => {
    const jobs = testMatrix([
      owner("@Course/Web", "browser"),
      owner("@Course/Web", "browser"),
      owner("@Account/REST", "browser"),
      owner("@Todo/Web", "browser"),
      owner("@Bus/Service", "integration", "tests/integration/bus.test.ts"),
    ]).include;
    expect(jobs.map((job) => job.name)).toEqual([
      "Course",
      "Account",
      "Todo",
      "Bus",
    ]);
    // Nothing is dropped and nothing runs twice.
    expect(jobs.flatMap((job) => job.tags.split(" || ")).toSorted()).toEqual([
      "@Account/REST",
      "@Bus/Service",
      "@Course/Web",
      "@Todo/Web",
    ]);
  });

  it.each(
    [
      [],
      ["@Homework/Web", "@Todo/Web"],
      ["Homework/Web"],
      ["@Homework/Web.*"],
    ].map((tags) => ({ tags })),
  )("rejects missing, ambiguous or invalid ownership: $tags", ({ tags }) => {
    expect(() =>
      testMatrix([
        { file: "case.test.ts", name: "case", tags, engine: "browser" },
      ]),
    ).toThrow("case: expected exactly one");
  });

  it("rejects spelling variants instead of creating new groups", () => {
    expect(() => testMatrix([owner("@Todos/Rest", "browser")])).toThrow(
      "unknown test tag",
    );
  });

  it("rejects an empty inventory", () => {
    expect(() => testMatrix([])).toThrow("No test combinations");
  });

  it.each([120, 121, 240, 241, 273])(
    "partitions %i browser cases and runs contracts exactly once",
    (count) => {
      const cases = Array.from({ length: count }, (_, index) =>
        owner("@Account/Web", "browser", `case-${index}.ts`),
      );
      const jobs = testMatrix([
        ...cases,
        owner("@Account/REST", "http"),
        owner(
          "@Account/Service",
          "integration",
          "tests/integration/account.ts",
        ),
      ]).include;
      const browser = jobs.filter((job) => job.browser);
      const shards = Math.ceil(count / 120);
      expect(browser.map((job) => job.shard)).toEqual(
        Array.from({ length: shards }, (_, index) => `${index + 1}/${shards}`),
      );
      expect(jobs.filter((job) => job.http)).toHaveLength(1);
      expect(jobs.filter((job) => job.integration)).toHaveLength(1);
      expect(jobs.flatMap((job) => job.integrationFiles)).toEqual([
        "tests/integration/account.ts",
      ]);
      expect(new Set(jobs.map((job) => job.name)).size).toBe(jobs.length);
      expect(jobs.every((job) => job.grep === "@Account/")).toBe(true);
      if (shards > 1) {
        expect(browser.every((job) => !job.http && !job.integration)).toBe(
          true,
        );
        expect(jobs.find((job) => job.http)?.browser).toBe(false);
      }
    },
  );

  it("does not create an empty contracts job for a browser-only domain", () => {
    const jobs = testMatrix(
      Array.from({ length: 121 }, () => owner("@Account/Web", "browser")),
    ).include;
    expect(jobs).toHaveLength(2);
    expect(
      jobs.every((job) => job.browser && !job.http && !job.integration),
    ).toBe(true);
  });

  it.each([120, 121, 240, 241, 249])(
    "partitions %i HTTP cases without repeating integration or browser cases",
    (count) => {
      const jobs = testMatrix([
        ...Array.from({ length: count }, (_, index) =>
          owner("@Comment/REST", "http", `case-${index}.ts`),
        ),
        owner(
          "@Comment/Service",
          "integration",
          "tests/integration/comment.ts",
        ),
        owner("@Comment/Web", "browser"),
      ]).include;
      const http = jobs.filter((job) => job.http);
      const shards = Math.ceil(count / 120);
      expect(http.map((job) => job.shard)).toEqual(
        Array.from({ length: shards }, (_, index) => `${index + 1}/${shards}`),
      );
      expect(jobs.filter((job) => job.integration)).toHaveLength(1);
      expect(jobs.filter((job) => job.browser)).toHaveLength(1);
      expect(new Set(jobs.map((job) => job.name)).size).toBe(jobs.length);
      expect(jobs.flatMap((job) => job.integrationFiles)).toEqual([
        "tests/integration/comment.ts",
      ]);
      if (shards > 1) {
        expect(http.every((job) => !job.integration && !job.browser)).toBe(
          true,
        );
        expect(jobs.find((job) => job.integration)?.http).toBe(false);
      }
    },
  );

  it("shards both Playwright engines independently in a mixed domain", () => {
    const jobs = testMatrix([
      ...Array.from({ length: 121 }, () => owner("@Homework/Web", "browser")),
      ...Array.from({ length: 121 }, () => owner("@Homework/REST", "http")),
      owner("@Homework/Service", "integration"),
    ]).include;
    expect(jobs).toHaveLength(5);
    expect(jobs.filter((job) => job.http).map((job) => job.shard)).toEqual([
      "1/2",
      "2/2",
    ]);
    expect(jobs.filter((job) => job.browser).map((job) => job.shard)).toEqual([
      "1/2",
      "2/2",
    ]);
    expect(jobs.filter((job) => job.integration)).toHaveLength(1);
    expect(jobs.every((job) => !(job.http && job.browser))).toBe(true);
    expect(jobs.map((job) => job.name)).toEqual([
      "Homework-contracts",
      "Homework-http-1",
      "Homework-http-2",
      "Homework-browser-1",
      "Homework-browser-2",
    ]);
  });

  it("does not create an empty contracts job for an HTTP-only domain", () => {
    const jobs = testMatrix(
      Array.from({ length: 121 }, () => owner("@Comment/REST", "http")),
    ).include;
    expect(jobs).toHaveLength(2);
    expect(
      jobs.every((job) => job.http && !job.browser && !job.integration),
    ).toBe(true);
  });

  it("checks the matrix limit after expanding Playwright shards", () => {
    const cases = Array.from({ length: 120 * 256 }, () =>
      owner("@Account/Web", "browser"),
    );
    expect(testMatrix(cases).include).toHaveLength(256);
    expect(() =>
      testMatrix([...cases, owner("@Account/REST", "http")]),
    ).toThrow("CI matrix limit");
  });
});
