import { expect, test } from "bun:test";
import { ContextMap } from "@life-ustc/campus-map";

test("motion retains crossing lines and holes, then replaces paths on pan, zoom and detail arrival", () => {
  const original = globalThis.Path2D;
  // Record the contours sent to Canvas without rasterizing them in Bun.
  globalThis.Path2D = class {
    contours = [];
    moveTo(x, y) {
      this.contours.push([[x, y]]);
    }
    lineTo(x, y) {
      this.contours.at(-1).push([x, y]);
    }
    closePath() {
      this.contours.at(-1).push("closed");
    }
  };
  try {
    const park = [
      [0, 0],
      [80, 0],
      [80, 80],
      [0, 80],
    ];
    const hole = [
      [20, 20],
      [25, 20],
      [25, 25],
    ];
    const map = new ContextMap(
      { getContext: () => null },
      {
        roads: [
          [
            1,
            "",
            [
              [-200, 40],
              [200, 40],
            ],
          ],
          [
            1,
            "",
            [
              [205, 0],
              [205, 80],
            ],
          ],
        ],
        rivers: [
          [
            [95, 0],
            [95, 80],
          ],
        ],
        zones: [["park", "", [park, hole]]],
      },
    );
    const overview = map.motionPaths(0, 0, 100, 100);
    expect(overview.get(1).contours).toEqual([
      [
        [-200, 40],
        [200, 40],
      ],
    ]);
    expect(overview.get("zone-park").contours).toEqual([
      [...park, "closed"],
      [...hole, "closed"],
    ]);
    expect(overview.has("river")).toBe(true);
    expect(map.motionPaths(10, 0, 110, 100)).toBe(overview);
    expect(map.motionPaths(30, 30, 60, 60).has("river")).toBe(false);

    const next = map.motionPaths(201, 0, 301, 100);
    expect(next.has("zone-park")).toBe(false);
    expect(next.get(1).contours).toContainEqual([
      [205, 0],
      [205, 80],
    ]);
    expect(map.needsNearby(0.1)).toBe(false);
    expect(map.needsNearby(1)).toBe(true);
    map.setNearby({
      streets: [],
      greens: [],
      buildings: [
        [
          "house",
          [
            [205, 10],
            [210, 10],
            [207, 15],
          ],
        ],
      ],
    });
    expect(map.needsNearby(1)).toBe(false);
    expect(map.motionPaths(201, 0, 301, 100).has("building")).toBe(true);
  } finally {
    if (original) globalThis.Path2D = original;
    else Reflect.deleteProperty(globalThis, "Path2D");
  }
});
