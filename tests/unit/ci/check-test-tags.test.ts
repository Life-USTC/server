import { describe, expect, it } from "vitest";
import { checkTestTags } from "../../ci/check-test-tags";

describe("test ownership tags", () => {
  it("accepts registered domain and method tags", () => {
    expect(() =>
      checkTestTags([
        { name: "service", tags: ["@Account/Service"] },
        { name: "HTTP", tags: ["@Account/REST"] },
        { name: "browser", tags: ["@Account/Web"] },
      ]),
    ).not.toThrow();
  });
  it.each(
    [
      [],
      ["@Homework/Web", "@Todo/Web"],
      ["Homework/Web"],
      ["@Homework/Web.*"],
    ].map((tags) => ({ tags })),
  )("rejects missing, ambiguous or invalid ownership: $tags", ({ tags }) => {
    expect(() => checkTestTags([{ name: "case", tags }])).toThrow(
      "case: expected exactly one",
    );
  });
  it("rejects unknown feature tags", () => {
    expect(() =>
      checkTestTags([{ name: "case", tags: ["@Todos/Rest"] }]),
    ).toThrow("unknown test tag");
  });
  it("rejects an empty inventory", () => {
    expect(() => checkTestTags([])).toThrow("No test combinations");
  });
});
