import assert from "node:assert/strict";
import { test } from "node:test";
import { publicationReturnHref } from "@/features/publications/lib/publication-page-navigation";
import {
  itemBoundary,
  itemState,
  periodText,
  sourceExcerpts,
  timelineHref,
} from "./timeline";

const labels = { from: "开始", until: "截止", unknown: "待定" };
const now = new Date("2027-01-12T15:59:59.999Z");
const item = {
  change: "announcement",
  startsAt: new Date("2026-12-23T16:00Z"),
  endsAt: new Date("2027-01-12T16:00Z"),
  startDay: true,
  endDay: true,
};
test("the whole last day is active and locally displayed, and cancellation wins", () => {
  assert.equal(periodText(item, labels), "2026-12-24 – 2027-01-12");
  assert.equal(itemState(item, now), "active");
  assert.equal(itemState(item, new Date(+now + 1)), "ended");
  assert.equal(itemState({ ...item, change: "cancelled" }, now), "cancelled");
  assert.equal(itemState({ ...item, startsAt: null }, now), "due");
  assert.equal(
    periodText({ ...item, startsAt: null }, labels),
    "截止 2027-01-12",
  );
});
test("an unknown finish is never displayed as an invented end time", () => {
  const single = {
    ...item,
    startsAt: now,
    endsAt: null,
    startDay: false,
    endDay: false,
  };
  assert.equal(itemBoundary(single), +now + 1);
  assert.equal(periodText(single, labels), "开始 2027-01-12 23:59");
  assert.equal(itemState(single, new Date(+now + 1)), "past");
  assert.equal(itemState({ ...single, startsAt: null }, now), "undated");
});
test("return links preserve the timeline query and reject unknown destinations", () => {
  const href = timelineHref({
    query: "东区",
    kind: "service_change",
    view: "archive",
    page: 2,
  });
  assert.ok(href.startsWith("/notices/updates?"));
  assert.equal(publicationReturnHref(href), href);
  assert.equal(
    publicationReturnHref(href.replace("/notices/updates", "/news/campus")),
    href,
  );
  for (const from of [
    "//host/news/campus",
    "/news/campus-other",
    "/news/campus/../admin",
  ])
    assert.equal(publicationReturnHref(from), "/news");
});

test("review and reading retain literal evidence once, including a shared passage", () => {
  const highlights = ["开始报名。", "关注报名情况。"];
  const items = [
    { evidence: "本周开始报名。面向全校学生。" },
    { evidence: "面向全校学生。" },
    { evidence: "本周开始报名。面向全校学生。" },
  ];
  const quotes = sourceExcerpts(highlights, items);
  assert.deepEqual(quotes, [
    "本周开始报名。面向全校学生。",
    "面向全校学生。",
    "关注报名情况。",
  ]);
  for (const { evidence } of items) {
    assert.ok(quotes.includes(evidence));
  }
  assert.deepEqual(sourceExcerpts(highlights, []), highlights);
});
