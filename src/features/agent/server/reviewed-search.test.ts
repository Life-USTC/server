import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewedTerms } from "./reviewed-search";

test("reviewed signals keep all requested concepts without per-query rules", () => {
  assert.deepEqual(reviewedTerms("东区哪里要停水"), reviewedTerms("东区停水"));
  const terms = reviewedTerms("高新校区 校车");
  assert.ok(terms.some((g) => g.includes("高新园区")));
  assert.ok(terms.some((g) => g.includes("班车")));
  assert.deepEqual(reviewedTerms("哪里可以找实习"), [["实习"]]);
  assert.deepEqual(reviewedTerms("Carbon Storage"), [["carbon"], ["storage"]]);
  assert.deepEqual(reviewedTerms("100%"), [["100%"]]);
});
