import assert from "node:assert/strict";
import { test } from "node:test";
import { getMessages } from "@/i18n/messages.server";
import { activityDetailPeriod } from "./detail-period";

const copy = getMessages("zh-cn").youngEvents;

test("activity details keep a notice's inclusive Shanghai day without showing invented clock times", () => {
  assert.equal(
    activityDetailPeriod(
      {
        startsAt: new Date("2026-12-21T16:00:00Z"),
        endsAt: new Date("2026-12-22T16:00:00Z"),
        startDay: true,
        endDay: true,
      },
      copy,
      "zh-cn",
    ),
    "2026年12月22日",
  );
  assert.equal(
    activityDetailPeriod(
      {
        startsAt: new Date("2026-12-31T01:30:00Z"),
        endsAt: new Date("2027-01-01T16:00:00Z"),
        startDay: false,
        endDay: true,
      },
      copy,
      "zh-cn",
    ),
    "2026年12月31日 09:30 – 2027年1月1日",
  );
});

test("activity details use the established localized range for precise times and omit unknown times", () => {
  assert.equal(
    activityDetailPeriod(
      {
        startsAt: new Date("2027-01-01T11:00:00Z"),
        endsAt: new Date("2027-01-01T13:00:00Z"),
        startDay: false,
        endDay: false,
      },
      copy,
      "zh-cn",
    ),
    "2027年1月1日 19:00–21:00",
  );
  assert.equal(
    activityDetailPeriod(
      {
        startsAt: null,
        endsAt: null,
        startDay: false,
        endDay: false,
      },
      copy,
      "zh-cn",
    ),
    null,
  );
});
