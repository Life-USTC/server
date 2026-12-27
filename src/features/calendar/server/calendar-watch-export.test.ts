import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type CalendarWatch,
  calendarPeriod,
  watchesOnDay,
} from "@/features/workspace/lib/campus-calendar";
import { appendCalendarWatches } from "./calendar-watch-export";

const base = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n";
const item: CalendarWatch = {
  occurrence: "abc",
  kind: "service_change",
  title: "停水 $&\n请储水",
  publicationId: "doc",
  approvedAt: new Date("2026-12-20T02:00:00Z"),
  startsAt: new Date("2026-12-31T15:00:00Z"),
  endsAt: new Date("2026-12-31T17:00:00Z"),
  startDay: false,
  endDay: false,
  locations: ["东校区"],
};
const copy = {
  allDay: "全天",
  kind: { deadline: "截止", service_change: "变动", activity: "活动" },
};
test("an overnight Shanghai service change spans only the affected dates, with a stable private feed", () => {
  assert.deepEqual(
    watchesOnDay([item], "2026-12-31", copy).map((r) => r.meta),
    ["23:00"],
  );
  assert.deepEqual(
    watchesOnDay([item], "2027-01-01", copy).map((r) => r.meta),
    ["01:00"],
  );
  assert.deepEqual(watchesOnDay([item], "2027-01-02", copy), []);
  const text = appendCalendarWatches(base, [item]);
  assert.equal(text, appendCalendarWatches(base, [item]));
  assert.equal(appendCalendarWatches(base, []), base);
  assert.equal(text.match(/END:VCALENDAR/g)?.length, 1);
  assert.ok(text.includes("DTSTART;TZID=Asia/Shanghai:20261231T230000"));
  assert.ok(text.includes("DTEND;TZID=Asia/Shanghai:20270101T010000"));
  assert.ok(text.includes("DTSTAMP:20261220T020000Z"));
  assert.ok(text.includes("停水 $&\\n请储水"));
});
test("a deadline marks only the inclusive last campus date and never supplies a missing deadline", () => {
  const row = {
    ...item,
    kind: "deadline",
    endsAt: new Date("2027-01-01T16:00:00Z"),
    endDay: true,
  };
  assert.equal(calendarPeriod({ ...row, endsAt: null }), null);
  assert.deepEqual(watchesOnDay([row], "2026-12-31", copy), []);
  assert.equal(watchesOnDay([row], "2027-01-01", copy)[0].meta, copy.allDay);
  const text = appendCalendarWatches(base, [row]);
  assert.ok(text.includes("DTSTART;VALUE=DATE:20270101"));
  assert.ok(!text.includes("DTSTART;TZID="));
  const midnight = { ...item, endsAt: new Date("2026-12-31T16:00:00Z") };
  assert.deepEqual(watchesOnDay([midnight], "2027-01-01", copy), []);
});

test("followed activities open the same detail from the workspace and ICS", () => {
  const notice = { ...item, kind: "activity", occurrence: "source-id" };
  const official = { ...notice, youngId: "official-id" };
  for (const [entry, path] of [
    [notice, "/activities/notice-source-id"],
    [official, "/activities/official-id"],
  ] as const) {
    assert.equal(watchesOnDay([entry], "2026-12-31", copy)[0].href, path);
    assert.ok(appendCalendarWatches(base, [entry]).includes(path));
  }
  assert.equal(
    watchesOnDay(
      [{ ...item, publicationType: "notice" }],
      "2026-12-31",
      copy,
    )[0].href,
    "/notices/doc",
  );
});
