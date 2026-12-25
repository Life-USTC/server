import assert from "node:assert/strict";
import { test } from "node:test";
import { youngWeekRange } from "./young-week";

test("this week uses a half-open Sunday-to-Sunday Shanghai range across years", () => {
  const week = youngWeekRange(new Date("2027-01-02T15:59:59Z"));
  assert.equal(week.gte.toISOString(), "2026-12-26T16:00:00.000Z");
  assert.equal(week.lt.toISOString(), "2027-01-02T16:00:00.000Z");
  assert.deepEqual(youngWeekRange(week.lt).gte, week.lt);
});
