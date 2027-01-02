import assert from "node:assert/strict";
import { test } from "node:test";
import { activityListTime } from "./list-time";

const zh = { startsAt: "开始：{value}", endsAt: "截止：{value}" };
const en = { startsAt: "Starts: {value}", endsAt: "Ends: {value}" };

test("localizes the date and keeps both clocks in one unit for a timed session", () => {
  const times = {
    startAt: "2027-01-13T03:30:00Z",
    endAt: "2027-01-13T05:30:00Z",
  };
  assert.deepEqual(activityListTime(times, "zh-cn", zh), [
    "2027年1月13日 11:30–13:30",
  ]);
  assert.deepEqual(activityListTime(times, "en-us", en), [
    "Jan 13, 2027 11:30–13:30",
  ]);
});

test("date-only ranges show the final stated day and omit synthetic clocks", () => {
  const dates = {
    startAt: "2027-05-15T00:00:00+08:00",
    endAt: "2027-05-24T00:00:00+08:00",
    startDay: true,
    endDay: true,
  };
  assert.deepEqual(activityListTime(dates, "zh-cn", zh), [
    "2027年5月15日至5月23日",
  ]);
  assert.deepEqual(activityListTime(dates, "en-us", en), [
    "May 15, 2027–May 23",
  ]);
  assert.deepEqual(
    activityListTime(
      { ...dates, endAt: "2027-05-16T00:00:00+08:00" },
      "zh-cn",
      zh,
    ),
    ["2027年5月15日"],
  );
});

test("cross-year ranges show both years and mixed precision keeps only the stated clock", () => {
  const times = {
    startAt: "2026-12-31T00:00:00+08:00",
    endAt: "2027-01-02T09:45:00+08:00",
    startDay: true,
  };
  assert.deepEqual(activityListTime(times, "zh-cn", zh), [
    "2026年12月31日至2027年1月2日 09:45",
  ]);
  assert.deepEqual(activityListTime(times, "en-us", en), [
    "Dec 31, 2026–Jan 2, 2027 09:45",
  ]);
});

test("partial bounds keep source precision and missing dates leave the column empty", () => {
  assert.deepEqual(
    activityListTime(
      { startAt: null, endAt: "2027-05-24T00:00:00+08:00", endDay: true },
      "en-us",
      en,
    ),
    ["May 23, 2027"],
  );
  assert.deepEqual(
    activityListTime({ startAt: null, endAt: null }, "zh-cn", zh),
    [],
  );
});
