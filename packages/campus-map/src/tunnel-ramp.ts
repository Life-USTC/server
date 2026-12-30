import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Matrix4,
  MeshStandardMaterial,
} from "three";
import { instancedStructure } from "./architecture-batch";
import type { Point } from "./types";

type RampStation = {
  x: number;
  y: number;
  nx: number;
  ny: number;
  distance: number;
};
type VectorPoint = [number, number, number];

const rampMaterial = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.92,
  side: DoubleSide,
});

export function tunnelRamp(path: Point[], width: number, owner: string) {
  const positions: number[] = [];
  const colors: number[] = [];
  const segmentNormals = path.slice(1).map(([x, y], i) => {
    const dx = x - path[i][0],
      dy = y - path[i][1],
      length = Math.hypot(dx, dy);
    return [-dy / length, dx / length, length];
  });
  let distance = 0;
  // The two edges share the same cross-section at each corner.
  const stations = path.map(([x, y], i) => {
    const before = segmentNormals[Math.max(0, i - 1)],
      after = segmentNormals[Math.min(i, segmentNormals.length - 1)];
    if (i) distance += before[2];
    const miterScale = 1 + before[0] * after[0] + before[1] * after[1];
    return {
      x,
      y,
      nx: (before[0] + after[0]) / miterScale,
      ny: (before[1] + after[1]) / miterScale,
      distance,
    };
  });
  const portal = stations[stations.length - 1],
    length = portal.distance;
  const point = (
    { x, y, nx, ny }: RampStation,
    offset: number,
    z: number,
  ): VectorPoint => [x + nx * offset, z, -y - ny * offset];
  const interpolate = (
    a: RampStation,
    b: RampStation,
    t: number,
  ): RampStation => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    nx: a.nx + (b.nx - a.nx) * t,
    ny: a.ny + (b.ny - a.ny) * t,
    distance: a.distance + (b.distance - a.distance) * t,
  });
  const sections = stations.slice(1).flatMap((b, i) => {
    const a = stations[i],
      steps = Math.ceil((b.distance - a.distance) / 2);
    return Array.from({ length: steps }, (_, j) =>
      interpolate(a, b, j / steps),
    );
  });
  sections.push(portal);
  function quad(
    a: VectorPoint,
    b: VectorPoint,
    c: VectorPoint,
    d: VectorPoint,
    light: Color,
    dark = light,
  ) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (const color of [light, light, dark, light, dark, dark])
      colors.push(color.r, color.g, color.b);
  }
  const half = width / 2,
    curb = 1.05,
    wall = 0.48,
    floor = (s: RampStation) => 0.38 + 0.8 * (1 - s.distance / length),
    top = (s: RampStation) => 1.56 + 2.63 * (s.distance / length) ** 1.7;
  const lit = new Color(0x92958d),
    shade = new Color(0x353b39),
    paving = new Color(0xc7c3b4),
    stoneFace = new Color(0xd6d0c0),
    cap = new Color(0xeae4d4),
    rail = new Color(0x365b60),
    marker = new Color(0xd5c38b);
  const tone = (s: RampStation) =>
    lit.clone().lerp(shade, (s.distance / length) ** 2);
  function strip(
    a: RampStation,
    b: RampStation,
    l: number,
    r: number,
    za: number,
    zb: number,
    start: Color,
    end = start,
  ) {
    quad(
      point(a, l, za),
      point(a, r, za),
      point(b, r, zb),
      point(b, l, zb),
      start,
      end,
    );
  }
  function sideFace(
    a: RampStation,
    b: RampStation,
    offset: number,
    lowA: number,
    highA: number,
    lowB: number,
    highB: number,
    color: Color,
  ) {
    quad(
      point(a, offset, lowA),
      point(a, offset, highA),
      point(b, offset, highB),
      point(b, offset, lowB),
      color,
    );
  }
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1],
      b = sections[i],
      fa = floor(a),
      fb = floor(b),
      ha = top(a),
      hb = top(b);
    strip(a, b, -half, half, fa, fb, tone(a), tone(b));
    for (const sign of [-1, 1]) {
      const outer = sign * half,
        inner = sign * (half - wall);
      const curbEdge = sign * (half - curb);
      strip(a, b, curbEdge, inner, fa + 0.065, fb + 0.065, paving);
      strip(
        a,
        b,
        curbEdge - sign * 0.45,
        curbEdge - sign * 0.62,
        fa + 0.019,
        fb + 0.019,
        marker,
      );
      sideFace(a, b, inner, fa, ha, fb, hb, stoneFace);
      sideFace(a, b, outer, 0.29, ha, 0.29, hb, stoneFace);
      strip(a, b, outer, inner, ha, hb, cap);
      const railEdge = outer - sign * 0.15;
      strip(a, b, railEdge, railEdge - sign * 0.09, ha + 0.15, hb + 0.15, rail);
      sideFace(
        a,
        b,
        railEdge,
        ha + 0.055,
        ha + 0.15,
        hb + 0.055,
        hb + 0.15,
        rail,
      );
      sideFace(
        a,
        b,
        railEdge - sign * 0.09,
        ha + 0.055,
        ha + 0.15,
        hb + 0.055,
        hb + 0.15,
        rail,
      );
    }
  }
  const portalPoint = (offset: number) => ({
    ...portal,
    x: portal.x + portal.ny * offset,
    y: portal.y - portal.nx * offset,
  });
  const front = portalPoint(2.5),
    back = portalPoint(3.3),
    soffit = top(portal),
    opening = half - wall,
    lining = new Color(0x575953),
    black = new Color(0x22282a);
  strip(
    portal,
    back,
    -opening,
    opening,
    floor(portal),
    floor(portal),
    shade,
    black,
  );
  strip(front, back, -half, half, soffit + 0.46, soffit + 0.46, cap);
  strip(front, back, -opening, opening, soffit, soffit, lining, black);
  quad(
    point(front, -half, soffit),
    point(front, half, soffit),
    point(front, half, soffit + 0.46),
    point(front, -half, soffit + 0.46),
    stoneFace,
  );
  quad(
    point(back, -opening, floor(portal)),
    point(back, opening, floor(portal)),
    point(back, opening, soffit),
    point(back, -opening, soffit),
    black,
  );
  const lamp = new Color(0xffe9bb);
  for (const sign of [-1, 1]) {
    const jamb = sign * opening,
      edge = sign * half;
    sideFace(
      portal,
      back,
      jamb,
      floor(portal),
      soffit,
      floor(portal),
      soffit,
      lining,
    );
    sideFace(
      portal,
      back,
      edge,
      0.29,
      soffit + 0.46,
      0.29,
      soffit + 0.46,
      stoneFace,
    );
    quad(
      point(portal, jamb, floor(portal)),
      point(portal, edge, 0.29),
      point(portal, edge, soffit),
      point(portal, jamb, soffit),
      stoneFace,
    );
    for (const at of [0.45, 1.65])
      sideFace(
        portalPoint(at),
        portalPoint(at + 0.72),
        jamb - sign * 0.028,
        soffit - 0.82,
        soffit - 0.65,
        soffit - 0.82,
        soffit - 0.65,
        lamp,
      );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = instancedStructure(geometry, rampMaterial, [owner]);
  mesh.setMatrixAt(0, new Matrix4());
  mesh.castShadow = true;
  // Vertex colors shade the narrow trench without self-shadow from its walls.
  mesh.receiveShadow = false;
  return mesh;
}
