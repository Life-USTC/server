import assert from "node:assert/strict";
import { test } from "node:test";
import indoor from "../../../../public/atlas/indoor.json";
import rooms from "../../../../public/atlas/rooms.json";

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
  assert.deepEqual(Object.keys(indoor).sort(), Object.keys(rooms).sort());
});
