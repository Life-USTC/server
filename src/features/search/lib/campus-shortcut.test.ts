import { strict as assert } from "node:assert";
import { test } from "node:test";
import { campuses } from "@/features/bus/server/bus-calendar-fallback.json";
import { campusShortcut } from "./campus-shortcut";

test("campus shortcuts preserve travel direction and leave article queries alone", () => {
  for (const from of campuses) {
    const to = campuses.find((stop) => stop.id !== from.id);
    assert.ok(to);
    assert.equal(
      campusShortcut(`${from.name}到${to.name}`)?.href,
      `/catalog/bus?from=${from.id}&to=${to.id}`,
    );
  }
  assert.equal(
    campusShortcut("西校区 → 东区")?.href,
    "/catalog/bus?from=2&to=1",
  );
  assert.equal(campusShortcut("东区到未知")?.href, "/catalog/bus");
  assert.equal(campusShortcut("校车调整通知"), undefined);
  assert.equal(campusShortcut("空教室")?.href, "/campus/map");
  assert.equal(campusShortcut("课表")?.href, "/workspace/calendar");
  assert.equal(campusShortcut("作业")?.href, "/workspace/homeworks");
});
