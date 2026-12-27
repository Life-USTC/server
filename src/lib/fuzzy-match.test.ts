import assert from "node:assert/strict";
import { test } from "node:test";
import { findClosestMatches, prepareFuzzyValue } from "./fuzzy-match";

test("section code suggestions keep the best three spellings and sort ties by code", () => {
  const candidates = [
    "MATH1001.08",
    "MATH1001.03",
    "MATH1001.01",
    "mAth1001.09",
    "MATH1002.09",
    "MATH1001.091",
  ].map(prepareFuzzyValue);
  const matches = findClosestMatches(
    prepareFuzzyValue(" math1001.09 "),
    candidates,
    0.55,
  );
  assert.deepEqual(matches, ["MATH1001.091", "MATH1001.01", "MATH1001.03"]);
});

test("repeated significant query tokens retain their weight", () => {
  const candidates = ["CS1001-CS1001.22", "CS1001-CS1002.22"].map(
    prepareFuzzyValue,
  );
  const matches = findClosestMatches(
    prepareFuzzyValue("CS1001-CS1001.21"),
    candidates,
    1.2,
  );
  assert.deepEqual(matches, ["CS1001-CS1001.22"]);
});

test("nearby codes from a different course and normalized exact matches are excluded", () => {
  const candidates = ["MATH1002.09", " math1001.09 "].map(prepareFuzzyValue);
  assert.deepEqual(
    findClosestMatches(prepareFuzzyValue("MATH1001.09"), candidates, 0.55),
    [],
  );
});
