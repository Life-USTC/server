import assert from "node:assert/strict";
import { test } from "node:test";
import { destination, eventDestinations, locate } from "./locations";

test("campus addresses resolve to the same place as reviewed organization keys", () => {
  assert.deepEqual(locate("西区图书馆403室"), [destination("west.library")]);
  assert.deepEqual(
    locate("西区活动中心二楼大礼堂")[0]?.href,
    "/campus/map?place=west.activity",
  );
  assert.deepEqual(locate("学生活动中心 报告厅 2026"), []);
  assert.deepEqual(destination("not-in-the-map"), null);
});
test("room links follow the actual traced floors", () => {
  assert.deepEqual(
    locate("第一场在３Ａ１０３，第二场在 G2B503").map((x) => x.room),
    ["3A103", "G2-B503"],
  );
});

test("index and details retain both event addresses and deduplicate rooms", () => {
  const { links } = eventDestinations("西区图书馆", [
    { placeInfo: "3A103" },
    { placeInfo: "３Ａ１０３" },
    null,
    {},
  ]);
  assert.deepEqual(
    links.map((v) => v.href),
    ["/campus/map?place=west.library", "/campus/map?room=3A103"],
  );
});
