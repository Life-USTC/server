import assert from "node:assert/strict";
import { test } from "node:test";
import type { NoticeActivityCalendarRow } from "@/features/activities/server/directory";
import { youngCalendarDays } from "@/features/young/lib/young-calendar";
import {
  activityCardTime,
  activityRowSource,
  noticeActivityDays,
  noticeActivityState,
  noticeActivityTime,
  noticeClockLabel,
} from "./directory-display";

const dayOnly: NoticeActivityCalendarRow = {
  source: "notice",
  activityId: "notice-one-day",
  publicationId: "public-notice",
  location: null,
  name: "展览",
  startAt: "2026-12-28T00:00:00+08:00",
  endAt: "2026-12-29T00:00:00+08:00",
  startDay: true,
  endDay: true,
  state: "upcoming",
  change: "announcement",
  applyStartAt: null,
  applyEndAt: null,
  sourceMissing: false,
};

test("date-only notices occupy their Shanghai date and render without midnight times", () => {
  const days = youngCalendarDays(
    "week",
    { start: "2026-12-27", end: "2026-12-29" },
    [dayOnly],
    "2026-12-28",
  );
  assert.deepEqual(
    days.map((day) => day.events.length),
    [0, 1, 0],
  );
  assert.equal(noticeActivityTime(dayOnly, "zh-cn"), "2026-12-28");
  assert.equal(noticeClockLabel(dayOnly, "zh-cn"), "时刻未注明");
  assert.equal(noticeActivityDays(dayOnly).crossesDay, false);
});

test("multi-day notices include their last stated day and preserve cancellations", () => {
  const changed = {
    ...dayOnly,
    endAt: "2026-12-30T00:00:00+08:00",
    change: "cancelled" as const,
  };
  const days = youngCalendarDays(
    "week",
    { start: "2026-12-27", end: "2026-12-30" },
    [changed],
    "2026-12-28",
  );
  assert.deepEqual(
    days.map((day) => day.events.length),
    [0, 1, 1, 0],
  );
  assert.equal(noticeActivityTime(changed, "zh-cn"), "2026-12-28 – 2026-12-29");
  assert.equal(noticeActivityDays(changed).crossesDay, true);
  assert.equal(
    noticeActivityState(changed, Date.parse("2026-12-28T12:00:00+08:00")),
    "cancelled",
  );
});

test("timed notices retain their original hour and minute", () => {
  const timed = {
    ...dayOnly,
    startAt: "2026-12-28T17:15:00+08:00",
    endAt: "2026-12-28T18:30:00+08:00",
    startDay: false,
    endDay: false,
  };
  assert.equal(noticeClockLabel(timed, "zh-cn"), "17:15–18:30");
});

test("explicit clocks use the same card text even when their sources differ", () => {
  const times = {
    startAt: "2026-12-28T17:15:00+08:00",
    endAt: "2026-12-28T18:30:00+08:00",
  };
  const notice = { ...dayOnly, ...times, startDay: false, endDay: false };
  const labels = { startsAt: "Starts {value}", endsAt: "Ends {value}" };
  for (const condensed of [true, false]) {
    assert.equal(
      activityCardTime(notice, "en-us", labels, condensed),
      activityCardTime(times, "en-us", labels, condensed),
    );
  }
  assert.equal(
    activityCardTime(dayOnly, "en-us", labels, true),
    "Time unspecified",
  );
  assert.equal(activityRowSource(notice), "notice");
  assert.equal(
    activityRowSource({
      ...times,
      youngId: "official",
      name: "Concert",
      applyStartAt: null,
      applyEndAt: null,
      location: null,
      sourceMissing: false,
    }),
    "young",
  );
});
