import assert from "node:assert/strict";
import { test } from "node:test";
import { youngCategories } from "./young-event-category";
import { matchesYoungEventsView } from "./young-event-view";

test("standalone activities are classified by their Shanghai dates", () => {
  const event = {
    startAt: new Date("2026-12-20T14:00:00Z"),
    endAt: new Date("2026-12-20T16:00:00Z"),
  };
  assert.equal(matchesYoungEventsView(event, "single"), false);
  assert.equal(matchesYoungEventsView(event, "long-term"), true);
  assert.equal(
    matchesYoungEventsView({ ...event, category: "长期项目" }, "long-term"),
    true,
  );
  assert.equal(
    matchesYoungEventsView({ ...event, endAt: null }, "single"),
    true,
  );
});

test("series parents and linked sessions both qualify for the series list", () => {
  const event = { startAt: null, endAt: null };
  assert.equal(
    matchesYoungEventsView(
      { ...event, category: youngCategories.series },
      "series",
    ),
    true,
  );
  const session = {
    ...event,
    categoryCode: "0",
    seriesParentYoungId: "parent",
  };
  assert.equal(matchesYoungEventsView(session, "series"), true);
  assert.equal(matchesYoungEventsView(session, "single"), false);
});

test("date-only notices end on the last stated Shanghai day", () => {
  const notice = {
    activityId: "notice-event",
    startAt: "2026-12-20T00:00:00+08:00",
    endAt: "2026-12-21T00:00:00+08:00",
    endDay: true,
  };
  assert.equal(matchesYoungEventsView(notice, "single"), true);
  assert.equal(matchesYoungEventsView(notice, "series"), false);
  const twoDays = { ...notice, endAt: "2026-12-22T00:00:00+08:00" };
  assert.equal(matchesYoungEventsView(twoDays, "long-term"), true);
});
