import assert from "node:assert/strict";
import { test } from "node:test";
import { sourceTimes } from "./source";

test("todo candidates require a full valid date and minute, preserving alternatives", () => {
  assert.deepEqual(
    sourceTimes("2027年1月3日、2027-02-29 12:00、12月8日 10:00"),
    [],
  );
  assert.deepEqual(
    sourceTimes("2027 年 1 月 3 日 12:00、2027-01-03 12:00 和 2027/1/4 9:30"),
    ["2027-01-03T12:00", "2027-01-04T09:30"],
  );
});
