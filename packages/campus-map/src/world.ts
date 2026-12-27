import type {
  Bounds,
  Camera,
  CameraTarget,
  Campus,
  CampusSource,
  MultiPolygon,
  Point,
  Projection,
  World,
  WorldFeature,
} from "./types";

// Campus meshes use their original local origins. Do not change archived coordinates.
export function origin([lon, lat]: Readonly<Point>): Point {
  return [(lon - 117.21) * 94648, (lat - 31.79) * 110883];
}
export const combine = (
  [x, y]: Readonly<Point>,
  [a, b]: Readonly<Point>,
): Point => [x + a, y + b];
const translate = (o: Point, g: MultiPolygon): MultiPolygon =>
  g.map((poly) => poly.map((ring) => ring.map((p) => combine(o, p))));
export function bounds(points: Iterable<Readonly<Point>>): Bounds {
  let l = Infinity,
    b = Infinity,
    r = -Infinity,
    t = -Infinity;
  for (const [x, y] of points) {
    l = Math.min(l, x);
    b = Math.min(b, y);
    r = Math.max(r, x);
    t = Math.max(t, y);
  }
  return [l, b, r, t];
}
export const midpoint = ([l, b, r, t]: Readonly<Bounds>): Point => [
  (l + r) / 2,
  (b + t) / 2,
];
// Keep the GPU cut plane, storey geometry and projected SVG hit areas aligned.
export const floorStep = (building: { h: number; lv: number }) =>
  Math.min(4.5, building.h / building.lv);

type FramedFeature<S extends CampusSource> = S["features"][number] &
  WorldFeature;
type FramedCampus<S extends CampusSource> = Omit<S, "features"> &
  Campus<FramedFeature<S>>;

export function campusesInFrame<S extends CampusSource>(
  source: Record<string, S>,
  groups: Record<string, readonly string[]> = {},
): World<FramedFeature<S>, FramedCampus<S>> {
  const sites = Object.values(source)
    .filter((c) => c.border)
    .map((c): FramedCampus<S> => {
      const o = origin(c.center),
        local = (p: Point) => combine(o, p);
      const features = c.features.map((f: S["features"][number]) => ({
        ...f,
        campus: c.id,
        p: local(f.p),
        ...(f.poly && { poly: translate(o, f.poly) }),
        ...(f.path && { path: f.path.map((line) => line.map(local)) }),
      }));
      const border = translate(o, c.border);
      const [left, bottom, right, top] = c.bounds;
      const extent = bounds(border.flat(2)),
        focus: Bounds = [...local([left, bottom]), ...local([right, top])];
      return {
        ...c,
        border,
        features,
        origin: o,
        extent,
        bounds: focus,
        mid: midpoint(focus),
        roads: c.roads.map((r) => ({ ...r, pts: r.pts.map(local) })),
        surfaces: c.surfaces.map((s) => ({ ...s, poly: translate(o, s.poly) })),
      };
    });
  const all = sites.flatMap((s) => s.features);
  return {
    sites,
    features: all,
    byId: new Map(all.map((f) => [f.id, f])),
    index: Object.fromEntries(sites.map((s) => [s.id, s])),
    extents: Object.fromEntries(
      Object.entries({ all: sites.map((s) => s.id), ...groups }).map(
        ([key, ids]) => [
          key,
          bounds(
            sites
              .filter((s) => ids.includes(s.id))
              .flatMap((s) => s.border.flat(2)),
          ),
        ],
      ),
    ),
  };
}
export const corners = ([l, b, r, t]: Readonly<Bounds>): Point[] => [
  [l, b],
  [l, t],
  [r, t],
  [r, b],
];
export const intersects = (
  [l, b, r, t]: Readonly<Bounds>,
  [a, c, d, e]: Readonly<Bounds>,
  margin = 0,
) => l < d + margin && r > a - margin && b < e + margin && t > c - margin;
export function visibleSites<S extends Pick<Campus, "extent">>(
  sites: readonly S[],
  v: Pick<Camera, "w" | "h" | "zoom">,
  proj: Projection,
): S[] {
  return sites.filter((s) =>
    intersects(
      bounds(corners(s.extent).map((p) => proj(p))),
      [0, 0, v.w, v.h],
      8 + 72 * v.zoom,
    ),
  );
}
export function fitView(
  rect: Readonly<Bounds>,
  v: Pick<Camera, "w" | "h" | "theta" | "tilt">,
  wide: boolean,
): CameraTarget {
  const small = v.w < 570,
    side = wide ? (small ? 43 : 106) : small ? 22 : 61,
    top = wide ? (small ? 59 : 95) : small ? 46 : 80,
    bottom = wide ? (small ? 61 : 88) : small ? 34 : 62;
  const c = Math.abs(Math.cos(v.theta)),
    s = Math.abs(Math.sin(v.theta)),
    t = Math.cos(v.tilt);
  const [l, b, r, u] = rect,
    spanX = (r - l) * c + (u - b) * s,
    spanY = ((r - l) * s + (u - b) * c) * t;
  const zoom = Math.min(
    Math.max(100, v.w - 2 * side) / spanX,
    Math.max(75, v.h - top - bottom) / spanY,
  );
  const [x, y] = midpoint(rect),
    dy = (top - bottom) / 2 / zoom / t;
  const pad = wide ? (small ? 20 : 29) : 0;
  return {
    cx: x - Math.sin(v.theta) * dy + (Math.cos(v.theta) * pad) / zoom,
    cy: y + Math.cos(v.theta) * dy + (Math.sin(v.theta) * pad) / zoom,
    zoom,
  };
}
// Give every campus an individual caption, even when all four neighboring sites
// almost coincide on a phone. The leader endpoint is always the true anchor.
export interface CampusAnchor<P extends { aed?: boolean } = { aed?: boolean }> {
  x: number;
  y: number;
  id: string;
  label: string;
  pin?: P;
  width?: number;
}

export type CampusLabel<A extends CampusAnchor = CampusAnchor> = A & {
  rect: Bounds;
  bx: number;
  by: number;
  cost: number;
  width: number;
  height: number;
};

export function campusLayout<A extends CampusAnchor>(
  anchors: readonly A[],
  w: number,
  h: number,
  blocked: readonly Bounds[] = [],
): CampusLabel<A>[] {
  const small = w < 570,
    pad = small ? 3 : 6,
    occupied = blocked.slice();
  const placed: CampusLabel<A>[] = [];
  for (const a of anchors[0]?.pin?.aed
    ? anchors
    : [...anchors].sort((a, b) => a.y - b.y)) {
    const { x, y, id, label } = a;
    const width =
        a.width || (small ? label.length * 12 + 19 : label.length * 13 + 26),
      height = a.pin?.aed
        ? small
          ? 27
          : 31
        : a.pin
          ? small
            ? 34
            : 38
          : small
            ? 27
            : 33;
    const nearest = anchors
      .filter((b) => b !== a)
      .sort(
        (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
      )
      .slice(0, 3);
    const away = (axis: "x" | "y") =>
      nearest.reduce(
        (v, b) =>
          v +
          (a[axis] - b[axis]) / Math.max(1, (b.x - x) ** 2 + (b.y - y) ** 2),
        0,
      );
    const angle = Math.atan2(away("y"), away("x"));
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    let best: CampusLabel<A> | undefined;
    for (const [qx, qy] of [
      [dx, dy],
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      for (let i = 0; i <= 8; i++) {
        const u = Math.max(
          6,
          Math.min(
            w - width - 6,
            x - width / 2 + qx * (width / 2 + 13 + i * 12),
          ),
        );
        const v = Math.max(
          5,
          Math.min(
            h - height - 5,
            y - height / 2 + qy * (height / 2 + 17 + i * 12),
          ),
        );
        const rect: Bounds = [u, v, u + width, v + height];
        let cost =
          Math.hypot(u + width / 2 - x, v + height / 2 - y) +
          (qx === dx && qy === dy ? -30 : 0);
        for (const box of occupied)
          if (intersects(rect, box, pad)) cost += 2400;
        for (const b of anchors)
          if (intersects(rect, [b.x - 6, b.y - 5, b.x + 6, b.y + 5], 2))
            cost += 250;
        const bx = Math.max(u, Math.min(x, u + width)),
          by = Math.max(v, Math.min(y, v + height));
        for (const b of anchors) {
          if (b.id !== id && toLine([x, y], [bx, by], [b.x, b.y]) < 7)
            cost += 375;
        }
        for (const k of placed) {
          if (
            intersectsLine(k.rect, [x, y], [bx, by]) ||
            intersectsLine(rect, [k.x, k.y], [k.bx, k.by])
          )
            cost += 345;
          if (
            Math.abs(y - k.y) > 6 &&
            (y - k.y) * (v + height / 2 - (k.rect[1] + k.rect[3]) / 2) < 0
          )
            cost += 90;
          if (
            Math.abs(x - k.x) > 6 &&
            (x - k.x) * (u + width / 2 - (k.rect[0] + k.rect[2]) / 2) < 0
          )
            cost += 90;
          if (crosses([x, y], [bx, by], [k.x, k.y], [k.bx, k.by])) cost += 65;
        }
        if (!best || cost < best.cost)
          best = { ...a, rect, bx, by, cost, width, height };
      }
    }
    if (best) {
      occupied.push(best.rect);
      placed.push(best);
    }
  }
  return placed;
}
function crosses(a: Point, b: Point, c: Point, d: Point) {
  const side = (p: Point, q: Point, r: Point) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function intersectsLine([l, t, r, b]: Bounds, start: Point, end: Point) {
  const box: Point[] = [
    [l, t],
    [r, t],
    [r, b],
    [l, b],
  ];
  return box.some((p, i) => crosses(p, box[(i + 1) % 4], start, end));
}
function toLine([x, y]: Point, [u, v]: Point, [a, b]: Point) {
  const dx = u - x,
    dy = v - y,
    t = Math.max(
      0,
      Math.min(
        1,
        ((a - x) * dx + (b - y) * dy) / Math.max(0.01, dx * dx + dy * dy),
      ),
    );
  return Math.hypot(a - x - dx * t, b - y - dy * t);
}
