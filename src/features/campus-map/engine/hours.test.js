import { expect, test } from "bun:test";
import { englishHours } from "./hours-copy.js";
import { availability } from "./rules.js";
import schedule from "./services.js";

test("English library hours retain the published periods and source", () => {
  const row = {
    title: "五楼东、西自习室",
    periods: [["07:00", "23:00"]],
    state: "部分开放",
    detail: "07:00–23:00 · 按周末安排",
    source: 12,
  };
  expect(englishHours(row)).toEqual({
    ...row,
    title: "East and West Study Rooms, 5F",
    state: "Partially open",
    detail: "07:00–23:00 · Weekend hours",
  });
  expect(row.title).toBe("五楼东、西自习室");
});

test("a later publication can extend hours without extending the semester", () => {
  const id = "test-site";
  const ref = Object.keys(schedule.records).find((key) =>
    Array.isArray(schedule.records[key]),
  );
  schedule.table[id] = [{ from: "2027-01-16", until: "2027-01-16", ref }];
  try {
    expect(availability({ id }, "2027-01-16", "10:00")).toHaveLength(
      schedule.records[ref].length,
    );
    expect(availability({ id }, "2027-01-17", "10:00")).toEqual([]);
  } finally {
    delete schedule.table[id];
  }
});

test("warn maintainers before the campus service calendar runs out", () => {
  const days = Object.keys(schedule.calendar).sort();
  const until = days.at(-1);
  expect(until).toMatch(/^\d{4}-\d\d-\d\d$/);
  const remaining = Math.floor(
    (Date.parse(until + "T16:00:00Z") - Date.now()) / 86400000,
  );
  if (remaining < 30)
    console.warn(
      `::warning file=src/features/campus-map/data/services.json::Campus calendar ends on ${until}. Refresh dated services and venue hours from published schedules.`,
    );
});
