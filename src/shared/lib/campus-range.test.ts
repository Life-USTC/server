import assert from "node:assert/strict";
import { test } from "node:test";
import { formatHomeworkDueRelativeTime } from "@/features/homeworks/lib/homework-presentation";
import { campusDateRange, campusDayHeading, campusRange } from "./campus-range";
import { formatSmartDate, formatSmartDateTime } from "./smart-date-format";

const zh = "zh-cn";
test("campus dates retain only meaningful repeated parts", () => {
  assert.equal(campusDateRange("2026-12-20", "2026-12-26", zh), "12月20–26日");
  assert.equal(
    campusDateRange("2026-11-30", "2026-12-01", zh),
    "11月30日–12月1日",
  );
  assert.equal(
    campusDateRange("2026-12-31", "2027-01-02", zh),
    "2026年12月31日–2027年1月2日",
  );
  assert.equal(
    campusRange("2026-12-20 15:00", "2026-12-20 17:00", zh),
    "2026年12月20日 15:00–17:00",
  );
  assert.equal(
    campusRange("2026-12-20 15:00", "2026-12-22 17:00", zh),
    "2026年12月20日 15:00 至 22日 17:00",
  );
  assert.equal(
    campusRange("2026-12-20T15:00Z", "2026-12-20T17:00Z", zh),
    "2026年12月20日 23:00–次日 01:00",
  );
  assert.match(
    campusRange("2026-12-31T15:00Z", "2026-12-31T17:00Z", "en-us"),
    /2026.*23:00.*2027.*01:00/,
  );
});
test("relative dates use Shanghai midnight and deadlines never expire early", () => {
  const ref = "2026-12-26T15:59:45Z";
  assert.equal(formatSmartDate("2026-12-25", ref, zh), "昨天");
  assert.equal(
    campusDayHeading("2026-12-26T16:00Z", ref, zh),
    "明天 · 12月27日 周日",
  );
  assert.equal(
    formatSmartDateTime("2026-12-30 14:00", ref, zh),
    "12月30日 周三 14:00",
  );
  assert.equal(
    formatSmartDateTime("2026-12-28 14:00", ref, "en-us"),
    "Day after tomorrow, 14:00",
  );
  assert.match(
    formatHomeworkDueRelativeTime("2026-12-26T16:00:00Z", ref, zh, ""),
    /^还剩/,
  );
  assert.match(formatHomeworkDueRelativeTime(ref, ref, zh, ""), /^已逾期/);
});
