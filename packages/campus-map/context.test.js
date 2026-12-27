import { expect, test } from "bun:test";
import { ContextMap } from "@life-ustc/campus-map";

// Record the contours sent to Canvas without rasterizing them in Bun.
class RecordingPath {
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
}

test("motion retains crossing lines and holes, then replaces paths on pan, zoom and detail arrival", () => {
  const original = globalThis.Path2D;
  globalThis.Path2D = RecordingPath;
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

test("the street context switches palettes and places localized labels", () => {
  const original = globalThis.Path2D;
  globalThis.Path2D = RecordingPath;
  try {
    const calls = [];
    const context = {
      setTransform() {},
      clearRect() {},
      save() {},
      restore() {},
      translate() {},
      scale() {},
      rotate() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      strokeText() {},
      fill() {
        calls.push(["fill", this.fillStyle]);
      },
      stroke() {
        calls.push(["stroke", this.strokeStyle]);
      },
      fillText(label) {
        calls.push(["label", label, this.fillStyle]);
      },
      measureText(label) {
        return { width: 6 * label.length };
      },
    };
    const canvas = { getContext: () => context };
    const map = new ContextMap(
      canvas,
      {
        roads: [
          [
            0,
            "中直路",
            [
              [0, 0],
              [110, 0],
            ],
          ],
        ],
        rivers: [],
        zones: [
          [
            "park",
            "星星公园",
            [
              [
                [150, 115],
                [290, 115],
                [290, 165],
                [150, 165],
              ],
            ],
          ],
          [
            "water",
            "",
            [
              [
                [330, 120],
                [380, 120],
                [370, 140],
              ],
            ],
          ],
        ],
      },
      {
        greens: [],
        buildings: [
          [
            "更衣室",
            [
              [130, 0],
              [145, 0],
              [140, 8],
            ],
          ],
        ],
        streets: [
          [
            0,
            false,
            "",
            [
              [140, 50],
              [180, 50],
            ],
          ],
        ],
      },
    );
    const paint = (moving) => {
      calls.length = 0;
      map.paint(
        800,
        360,
        ([x, y]) => [100 + x, 220 - y],
        1,
        [],
        false,
        moving,
        canvas,
      );
      return calls.slice();
    };
    const light = paint(false);
    expect(light).toContainEqual(["fill", "#d4e7d1"]);
    expect(light).toContainEqual(["label", "中直路", "#788d83"]);

    map.dark = true;
    const translations = { 中直路: "Zhongzhi Road", 星星公园: "Xingxing Park" };
    map.displayName = (name) => translations[name];
    const settled = paint(false);
    expect(settled).toContainEqual(["label", "Zhongzhi Road", "#bbcacc"]);
    expect(settled).toContainEqual(["label", "Xingxing Park", "#aecbb9"]);

    const motion = paint(true);
    expect(motion.some(([kind]) => kind === "label")).toBe(false);
    for (const scene of [settled, motion]) {
      expect(scene).toContainEqual(["fill", "#253932"]);
      expect(scene).toContainEqual(["fill", "#19374b"]);
      expect(scene).toContainEqual(["fill", "#26363d"]);
      expect(scene).toContainEqual(["stroke", "#3a4e54"]);
    }
  } finally {
    if (original) globalThis.Path2D = original;
    else Reflect.deleteProperty(globalThis, "Path2D");
  }
});
