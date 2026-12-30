import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { ContextMap, type MapPaintContext } from "./src/context";
import type { Point } from "./src/types";

// Record the contours sent to Canvas without rasterizing them in Bun.
class RecordingPath implements Path2D {
  contours: (Point | "closed")[][] = [];
  moveTo(x: number, y: number) {
    this.contours.push([[x, y]]);
  }
  lineTo(x: number, y: number) {
    this.contours.at(-1)?.push([x, y]);
  }
  closePath() {
    this.contours.at(-1)?.push("closed");
  }
  addPath = unexpectedPathOperation;
  arc = unexpectedPathOperation;
  arcTo = unexpectedPathOperation;
  bezierCurveTo = unexpectedPathOperation;
  ellipse = unexpectedPathOperation;
  quadraticCurveTo = unexpectedPathOperation;
  rect = unexpectedPathOperation;
  roundRect = unexpectedPathOperation;
}

function unexpectedPathOperation() {
  throw new Error("Unexpected path operation");
}

function contours(path: Path2D | undefined) {
  if (!(path instanceof RecordingPath))
    throw new Error("Expected a recorded path");
  return path.contours;
}

function recordPaint() {
  type Style = CanvasRenderingContext2D["fillStyle"];
  const calls: (["fill" | "stroke", Style] | ["label", string, Style])[] = [];
  const context = {
    fillStyle: "",
    font: "",
    globalAlpha: 1,
    lineCap: "butt",
    lineJoin: "miter",
    lineWidth: 1,
    strokeStyle: "",
    textAlign: "start",
    textBaseline: "alphabetic",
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
    fillText(label: string) {
      calls.push(["label", label, this.fillStyle]);
    },
    measureText(label: string) {
      return { width: 6 * label.length };
    },
  } satisfies MapPaintContext;
  return { canvas: { width: 0, height: 0, getContext: () => context }, calls };
}

type PaintCalls = ReturnType<typeof recordPaint>["calls"];
function assertPaintCall(calls: PaintCalls, expected: PaintCalls[number]) {
  assert.ok(
    calls.some((call) => isDeepStrictEqual(call, expected)),
    `Expected a canvas call matching ${JSON.stringify(expected)}`,
  );
}

test("motion retains crossing lines and holes, then replaces paths on pan, zoom and detail arrival", () => {
  const original = globalThis.Path2D;
  globalThis.Path2D = RecordingPath;
  try {
    const park: Point[] = [
      [0, 0],
      [80, 0],
      [80, 80],
      [0, 80],
    ];
    const hole: Point[] = [
      [20, 20],
      [25, 20],
      [25, 25],
    ];
    const map = new ContextMap(recordPaint().canvas, {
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
    });
    const overview = map.motionPaths(0, 0, 100, 100);
    assert.deepEqual(contours(overview.get(1)), [
      [
        [-200, 40],
        [200, 40],
      ],
    ]);
    assert.deepEqual(contours(overview.get("zone-park")), [
      [...park, "closed"],
      [...hole, "closed"],
    ]);
    assert.equal(overview.has("river"), true);
    assert.equal(map.motionPaths(10, 0, 110, 100), overview);
    assert.equal(map.motionPaths(30, 30, 60, 60).has("river"), false);

    const next = map.motionPaths(201, 0, 301, 100);
    assert.equal(next.has("zone-park"), false);
    assert.ok(
      contours(next.get(1)).some((line) =>
        isDeepStrictEqual(line, [
          [205, 0],
          [205, 80],
        ]),
      ),
    );
    assert.equal(map.needsNearby(0.1), false);
    assert.equal(map.needsNearby(1), true);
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
    assert.equal(map.needsNearby(1), false);
    assert.equal(map.motionPaths(201, 0, 301, 100).has("building"), true);
  } finally {
    if (original) globalThis.Path2D = original;
    else Reflect.deleteProperty(globalThis, "Path2D");
  }
});

test("the street context switches palettes and places localized labels", () => {
  const original = globalThis.Path2D;
  globalThis.Path2D = RecordingPath;
  try {
    const { canvas, calls } = recordPaint();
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
            "footpath",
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
    const paint = (moving: boolean) => {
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
    assertPaintCall(light, ["fill", "#d4e7d1"]);
    assertPaintCall(light, ["label", "中直路", "#788d83"]);

    map.dark = true;
    const translations: Partial<Record<string, string>> = {
      中直路: "Zhongzhi Road",
      星星公园: "Xingxing Park",
    };
    map.displayName = (name) => translations[name];
    const settled = paint(false);
    assertPaintCall(settled, ["label", "Zhongzhi Road", "#bbcacc"]);
    assertPaintCall(settled, ["label", "Xingxing Park", "#aecbb9"]);

    const motion = paint(true);
    assert.equal(
      motion.some(([kind]) => kind === "label"),
      false,
    );
    for (const scene of [settled, motion]) {
      assertPaintCall(scene, ["fill", "#253932"]);
      assertPaintCall(scene, ["fill", "#19374b"]);
      assertPaintCall(scene, ["fill", "#26363d"]);
      assertPaintCall(scene, ["stroke", "#3a4e54"]);
    }
  } finally {
    if (original) globalThis.Path2D = original;
    else Reflect.deleteProperty(globalThis, "Path2D");
  }
});
