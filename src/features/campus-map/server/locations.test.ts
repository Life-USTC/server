import assert from "node:assert/strict";
import { test } from "node:test";
import indoor from "../../../../public/atlas/indoor.json";
import rooms from "../../../../public/atlas/rooms.json";
import { destination, locate } from "./locations";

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
  for (const [fid, site] of Object.entries(rooms)) {
    const building: Record<string, { rooms: object }> =
      indoor[fid as keyof typeof indoor];
    for (const [floor, plan] of Object.entries(site.floors)) {
      const traced = building[floor as keyof typeof building];
      assert.deepEqual(
        Object.keys(traced.rooms).sort(),
        Object.keys(plan.rooms).sort(),
      );
    }
  }
  assert.deepEqual(
    locate("第一场在３Ａ１０３，第二场在 G2B503").map((x) => x.room),
    ["3A103", "G2-B503"],
  );
});
