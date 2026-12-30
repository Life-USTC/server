import assert from "node:assert/strict";
import { test } from "node:test";
import { englishHours } from "./hours-copy";
import { availability } from "./rules";
import schedule from "./services";

test("English library hours retain the published periods and source", () => {
  const row = {
    title: "五楼东、西自习室",
    periods: [["07:00", "23:00"]],
    state: "部分开放",
    detail: "07:00–23:00 · 按周末安排",
    source: 12,
  };
  assert.deepEqual(englishHours(row), {
    ...row,
    title: "East and West Study Rooms, 5F",
    state: "Partially open",
    detail: "07:00–23:00 · Weekend hours",
  });
  assert.equal(row.title, "五楼东、西自习室");
});

test("a later publication can extend hours without extending the semester", () => {
  const id = "test-site";
  const ref = Object.keys(schedule.records).find((key) =>
    Array.isArray(schedule.records[key]),
  );
  if (ref === undefined) throw new Error("Expected a published hours record");
  const record = schedule.records[ref];
  if (!Array.isArray(record)) throw new Error("Expected a list of hours");
  schedule.table[id] = [{ from: "2027-01-16", until: "2027-01-16", ref }];
  try {
    assert.equal(
      availability({ id }, "2027-01-16", "10:00").length,
      record.length,
    );
    assert.deepEqual(availability({ id }, "2027-01-17", "10:00"), []);
  } finally {
    delete schedule.table[id];
  }
});

test("warn maintainers before the campus service calendar runs out", () => {
  const days = Object.keys(schedule.calendar).sort();
  const until = days.at(-1);
  if (until === undefined) throw new Error("Expected a campus calendar date");
  assert.match(until, /^\d{4}-\d\d-\d\d$/);
  const remaining = Math.floor(
    (Date.parse(`${until}T16:00:00Z`) - Date.now()) / 86400000,
  );
  if (remaining < 30)
    console.warn(
      `::warning file=src/features/campus-map/data/services.json::Campus calendar ends on ${until}. Refresh dated services and venue hours from published schedules.`,
    );
});
