import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import campuses from "../../../../public/atlas/campuses.json";
import rooms from "../../../../public/atlas/rooms.json";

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
    }
  }
});
