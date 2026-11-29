import { describe, expect, it } from "vitest";
import { type TestOwner, testMatrix } from "../../ci/test-matrix";

const owner = (
  tag: string,
  engine: TestOwner["engine"],
  file = "case.ts",
): TestOwner => ({
  name: `${tag} ${engine} ${file}`,
  file,
  tags: [tag],
  engine,
});
const cases = (count: number, engine: TestOwner["engine"]) =>
  Array.from({ length: count }, (_, index) =>
    owner("@Account/Service", engine, `case-${index}.ts`),
  );

describe("engine CI matrix", () => {
  it("pools features without serializing their engines", () => {
    expect(
      testMatrix([
        owner("@Account/Service", "integration"),
        owner("@Account/REST", "http"),
        owner("@Account/Web", "browser"),
        owner("@Young/Service", "integration"),
        owner("@Young/REST", "http"),
        owner("@Young/Web", "browser"),
      ]),
    ).toEqual({
      include: [
        { name: "browser-1", engine: "browser", shard: "1/1" },
        { name: "http-1", engine: "http", shard: "1/1" },
        { name: "integration-1", engine: "integration", shard: "1/1" },
      ],
    });
  });
  it.each([
    ["http", 600],
    ["browser", 550],
  ] as const)(
    "covers every %s shard exactly once at budget boundaries",
    (engine, budget) => {
      for (const count of [
        1,
        budget - 1,
        budget,
        budget + 1,
        budget * 2,
        budget * 2 + 1,
        273,
      ]) {
        const jobs = testMatrix(cases(count, engine)).include;
        const shards = Math.ceil(count / budget);
        expect(jobs).toHaveLength(shards);
        expect(jobs.map((job) => job.shard)).toEqual(
          Array.from(
            { length: shards },
            (_, index) => `${index + 1}/${shards}`,
          ),
        );
        expect(jobs.every((job) => job.engine === engine)).toBe(true);
        expect(new Set(jobs.map((job) => job.name)).size).toBe(shards);
        expect(jobs.every((job) => !/[\\/:*?"<>|]/.test(job.name))).toBe(true);
      }
    },
  );
  it("budgets integration separately and caps native file shards at the file count", () => {
    const manyCases = cases(1201, "integration");
    expect(testMatrix(manyCases).include.map((job) => job.shard)).toEqual([
      "1/3",
      "2/3",
      "3/3",
    ]);
    expect(
      testMatrix(manyCases.map((test) => ({ ...test, file: "one-file.ts" })))
        .include,
    ).toEqual([{ name: "integration-1", engine: "integration", shard: "1/1" }]);
  });
  it("keeps other engines' fractions unchanged when a domain grows", () => {
    const jobs = testMatrix([
      ...cases(1101, "browser"),
      ...cases(600, "http"),
      ...cases(601, "integration"),
    ]).include;
    expect(jobs.map((job) => [job.engine, job.shard])).toEqual([
      ["browser", "1/3"],
      ["browser", "2/3"],
      ["browser", "3/3"],
      ["http", "1/1"],
      ["integration", "1/2"],
      ["integration", "2/2"],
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
      testMatrix([{ file: "case.ts", name: "case", tags, engine: "browser" }]),
    ).toThrow("case: expected exactly one");
  });
  it("rejects unknown feature tags", () => {
    expect(() => testMatrix([owner("@Todos/Rest", "browser")])).toThrow(
      "unknown test tag",
    );
  });
  it("rejects missing integration files", () => {
    expect(() =>
      testMatrix([owner("@Account/Service", "integration", "")]),
    ).toThrow("missing integration file");
  });
  it("rejects an empty inventory", () => {
    expect(() => testMatrix([])).toThrow("No test combinations");
  });
  it("enforces the expanded GitHub matrix limit", () => {
    expect(testMatrix(cases(550 * 256, "browser")).include).toHaveLength(256);
    expect(() =>
      testMatrix([
        ...cases(550 * 256, "browser"),
        owner("@Account/REST", "http"),
      ]),
    ).toThrow("CI matrix limit");
  });
});
