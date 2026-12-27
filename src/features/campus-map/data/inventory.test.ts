import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import campuses from "../../../../public/atlas/campuses.json";
import rooms from "../../../../public/atlas/rooms.json";
import { floorAccess } from "../engine/access.js";

const atlas = new URL("../../../../public/atlas/", import.meta.url);

test("each campus has one compressed GLB and a motion preview", () => {
  for (const [dir, ext] of [
    ["models", "bin"],
    ["sites", "webp"],
  ] as const) {
    assert.deepEqual(
      readdirSync(new URL(dir, atlas)).sort(),
      Object.keys(campuses)
        .map((id) => `${id}.${ext}`)
        .sort(),
    );
  }
  for (const id of Object.keys(campuses)) {
    const glb = inflateSync(readFileSync(new URL(`models/${id}.bin`, atlas)));
    assert.equal(glb.toString("ascii", 0, 4), "glTF");
    assert.equal(glb.readUInt32LE(8), glb.length);
  }
});

test("room links follow the actual traced floors", () => {
  assert.deepEqual(
    readdirSync(new URL("indoor", atlas)).sort(),
    Object.keys(rooms)
      .map((id) => `${id}.json`)
      .sort(),
  );
  for (const [fid, site] of Object.entries(rooms)) {
    const building = JSON.parse(
      readFileSync(new URL(`indoor/${fid}.json`, atlas), "utf8"),
    );
    assert.deepEqual(
      Object.keys(building).sort(),
      Object.keys(site.floors).sort(),
    );
    for (const [floor, plan] of Object.entries(site.floors)) {
      assert.deepEqual(
        Object.keys(building[floor].rooms).sort(),
        Object.keys(plan.rooms).sort(),
      );
      const { facilities = [], outline } = building[floor];
      if (!facilities.length) continue;
      const { notes, sources } = floorAccess(fid, floor);
      assert.ok(
        notes.length && sources.length > 1,
        `${fid} ${floor}F needs a facility source`,
      );
      const seen = new Set<string>();
      for (const { kind, p, angle } of facilities) {
        assert.ok(["stairs", "lift", "entry"].includes(kind));
        assert.ok(angle === undefined || Number.isFinite(angle));
        assert.equal(p.length, 2);
        for (const axis of [0, 1]) {
          const range = outline.map((point: number[]) => point[axis]);
          assert.ok(Number.isFinite(p[axis]));
          assert.ok(
            p[axis] >= Math.min(...range) - 1 &&
              p[axis] <= Math.max(...range) + 1,
          );
        }
        assert.ok(!seen.has(p.join(",")));
        seen.add(p.join(","));
      }
    }
  }
});
