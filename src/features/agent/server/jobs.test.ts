import assert from "node:assert/strict";
import { test } from "node:test";
import * as z from "zod";
import { analysisProblem } from "./analysis-problem";

test("job diagnostics distinguish output limits from tool arguments without retaining paths", () => {
  const schema = z.object({
    highlights: z.array(z.string()).max(4),
    time: z.iso.time().optional(),
    privateField: z.string().optional(),
  });
  const problem = (value: unknown) =>
    analysisProblem(schema.safeParse(value).error);
  assert.equal(
    problem({ highlights: Array(5).fill("excerpt") }),
    "highlights_limit",
  );
  assert.equal(problem({ highlights: [], time: "invalid" }), "tool_arguments");
  assert.equal(problem({ highlights: [], privateField: 1 }), "invalid_schema");
});

test("job diagnostics never copy unknown exception text", () => {
  assert.equal(
    analysisProblem(Error("unverified evidence")),
    "unverified_evidence",
  );
  assert.equal(
    analysisProblem(Error("unverified event evidence")),
    "unverified_event",
  );
  assert.equal(
    analysisProblem(new DOMException("request", "TimeoutError")),
    "timeout",
  );
  assert.equal(
    analysisProblem(Error("unverified evidence: private excerpt")),
    "analysis",
  );
});
