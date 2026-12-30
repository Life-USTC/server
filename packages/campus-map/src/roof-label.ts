import { tiltAngle } from "./tile-frame";
import type { CampusFeature, Point, Polygon } from "./types";
import { bounds } from "./world";

export function roofName(label: string) {
  const name = label.trim();
  const number = name
    .replace(/\s/g, "")
    .match(
      /^(?:(?:东|西|中|南|北)校?区|高新校?区|太湖路园区)?(?:(?:学生|研究生|本科生|教工)?(?:公寓|宿舍|家属楼))?(\d+(?:、\d+)*)(?:号(?:宿舍)?楼|#)$/,
    );
  if (number) return `${number[1]}#`;
  return name
    .replace(/^第([一二三四五六七八九十]+)教学楼/, "$1教")
    .replace(/^([一二三四五六七八九十]+教)\s*([A-Z、]+)\s*楼$/, "$1 $2")
    .replace(/^(?:[东西南北中]校?区|高新校?区)(?=(?:老)?图书馆$|学生食堂$)/, "")
    .replace(/^(\d+)\s+号学科楼/, "$1号学科楼");
}

export interface RoofBox {
  center: Point;
  angle: number;
  width: number;
  height: number;
}

type Roof = Pick<CampusFeature, "p" | "poly">;
type Span = [min: number, max: number];

const layouts = new WeakMap<
  Roof,
  { width: number; height: number; box: RoofBox | null }
>();

// Intersect horizontal spans between every pair of vertex heights. Both
// ends of each sloped edge constrain the span, including courtyard walls.
function bands(poly: Polygon) {
  const levels = [...new Set(poly.flat().map((p) => p[1]))].sort(
    (a, b) => a - b,
  );
  const ys = [levels[0]];
  for (let i = 1; i < levels.length; i++) {
    const a = levels[i - 1],
      b = levels[i],
      steps = Math.min(6, Math.ceil((b - a) / 4));
    for (let j = 1; j < steps; j++) ys.push(a + ((b - a) * j) / steps);
    ys.push(b);
  }
  const edges = poly.flatMap((r) =>
    r.map(([x, y], i) => {
      const [u, v] = r[(i + 1) % r.length];
      return {
        lo: Math.min(y, v),
        hi: Math.max(y, v),
        at: (t: number) => x + ((t - y) * (u - x)) / (v - y),
      };
    }),
  );
  const result = [];
  for (let i = 1; i < ys.length; i++) {
    const a = ys[i - 1],
      b = ys[i],
      mid = (a + b) / 2;
    const cuts = edges
      .filter((e) => e.lo < mid && mid < e.hi)
      .sort((l, r) => l.at(mid) - r.at(mid));
    const spans: Span[] = [];
    for (let j = 1; j < cuts.length; j += 2) {
      const left = cuts[j - 1],
        right = cuts[j];
      spans.push([
        Math.max(left.at(a), left.at(b)),
        Math.min(right.at(a), right.at(b)),
      ]);
    }
    result.push({ a, b, spans });
  }
  return result;
}

// Average parallel and perpendicular facade bearings modulo a quarter turn.
// Long walls carry more weight than small recesses or stairwell projections.
function roofFrame(poly: Polygon, origin: Point) {
  let a = 0,
    b = 0;
  const ring = poly[0];
  ring.forEach(([x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length],
      weight = (u - x) ** 2 + (v - y) ** 2;
    const t = 4 * Math.atan2(v - y, u - x);
    a += weight * Math.cos(t);
    b += weight * Math.sin(t);
  });
  let angle = Math.atan2(b, a) / 4;
  const local = ([x, y]: Point): Point => [
    (x - origin[0]) * Math.cos(angle) + (y - origin[1]) * Math.sin(angle),
    (y - origin[1]) * Math.cos(angle) - (x - origin[0]) * Math.sin(angle),
  ];
  const [l, bottom, r, top] = bounds(ring.map(local));
  if (top - bottom > (r - l) * 1.04)
    angle += angle > 0 ? -Math.PI / 2 : Math.PI / 2;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return {
    angle,
    rings: poly.map((r) => r.map(local)),
    world: (x: number, y: number): Point => [
      origin[0] + x * c - y * s,
      origin[1] + x * s + y * c,
    ],
  };
}

export function roofBox(f: Roof, width: number, height: number) {
  if (!f.poly) return null;
  const cached = layouts.get(f);
  if (cached?.width === width && cached.height === height) return cached.box;
  let box: RoofBox | null = null;
  let score = 0;
  const bias = width < 30 ? 1.45 : 0.2;
  for (const poly of f.poly) {
    const { angle, rings, world } = roofFrame(poly, f.p);
    const [l, b, r, t] = bounds(rings[0]);
    const rows = bands(rings);
    for (let i = 0; i < rows.length; i++) {
      let spans: Span[] = [[l, r]];
      for (let j = i; j < rows.length && spans.length; j++) {
        const next: Span[] = [];
        for (const [x, u] of spans)
          for (const [left, right] of rows[j].spans) {
            const a = Math.max(x, left),
              z = Math.min(u, right);
            if (z <= a) continue;
            next.push([a, z]);
            const y = rows[i].a,
              v = rows[j].b;
            const size = Math.min(
              (z - a) / width,
              ((v - y) * Math.cos(tiltAngle)) / height,
            );
            const cx = (a + z) / 2,
              cy = (y + v) / 2;
            const value =
              size / (1 + bias * Math.hypot(cx / (r - l), cy / (t - b)));
            if (value > score) {
              score = value;
              box = {
                center: world(cx, cy),
                angle,
                width: z - a,
                height: v - y,
              };
            }
          }
        spans = next;
      }
    }
  }
  layouts.set(f, { width, height, box });
  return box;
}
