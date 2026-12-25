import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";

const stone = 0xece7dc,
  glass = 0x60858c,
  frame = 0x385861,
  brick = 0xb4644b,
  roof = 0xf3f0e9,
  concrete = 0xcbc7b9,
  lawn = 0x83ac7f;
const up = new Vector3(0, 1, 0);
function canopy() {
  const vertices = [],
    indices = [],
    steps = 24;
  for (let side = 0; side < 4; side++) {
    const start = vertices.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 - 1;
      for (let j = 0; j <= steps; j++) {
        const u = j / steps;
        const [halfWidth, halfDepth] = side % 2 ? [0.14, 0.2] : [0.2, 0.14];
        let x = t * (0.5 + (halfWidth - 0.5) * u),
          z = 0.5 + u * (halfDepth - 0.5 - 0.044 * (1 - t * t));
        for (let k = 0; k < side; k++) [x, z] = [-z, x];
        vertices.push(
          x,
          0.5 -
            u * 0.93 -
            (1 - t * t) * (0.3 * (1 - u) + 0.11 * Math.sin(Math.PI * u)),
          z,
        );
        if (i && j) {
          const a = start + (i - 1) * (steps + 1) + j - 1,
            b = a + steps + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
const rampMaterial = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.92,
  side: DoubleSide,
});

function tunnelRamp(path, width, owner) {
  const positions = [],
    colors = [];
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
  const portal = stations.at(-1),
    length = portal.distance;
  const point = ({ x, y, nx, ny }, offset, z) => [
    x + nx * offset,
    z,
    -y - ny * offset,
  ];
  const interpolate = (a, b, t) =>
    Object.fromEntries(
      Object.keys(a).map((k) => [k, a[k] + (b[k] - a[k]) * t]),
    );
  const sections = stations.slice(1).flatMap((b, i) => {
    const a = stations[i],
      steps = Math.ceil((b.distance - a.distance) / 2);
    return Array.from({ length: steps }, (_, j) =>
      interpolate(a, b, j / steps),
    );
  });
  sections.push(portal);
  function quad(a, b, c, d, light, dark = light) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (const color of [light, light, dark, light, dark, dark])
      colors.push(color.r, color.g, color.b);
  }
  const half = width / 2,
    curb = 1.05,
    wall = 0.48,
    floor = (s) => 0.38 + 0.8 * (1 - s.distance / length),
    top = (s) => 1.56 + 2.63 * (s.distance / length) ** 1.7;
  const lit = new Color(0x92958d),
    shade = new Color(0x353b39),
    paving = new Color(0xc7c3b4),
    stoneFace = new Color(0xd6d0c0),
    cap = new Color(0xeae4d4),
    rail = new Color(0x365b60),
    marker = new Color(0xd5c38b);
  const tone = (s) => lit.clone().lerp(shade, (s.distance / length) ** 2);
  function strip(a, b, l, r, za, zb, start, end = start) {
    quad(
      point(a, l, za),
      point(a, r, za),
      point(b, r, zb),
      point(b, l, zb),
      start,
      end,
    );
  }
  function sideFace(a, b, offset, lowA, highA, lowB, highB, color) {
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
  const portalPoint = (offset) => ({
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
  const mesh = new InstancedMesh(geometry, rampMaterial, 1);
  mesh.setMatrixAt(0, new Matrix4());
  mesh.userData.owners = [owner];
  mesh.castShadow = true;
  // Vertex colors shade the narrow trench without self-shadow from its walls.
  mesh.receiveShadow = false;
  return mesh;
}

export function structures(site) {
  const group = new Group(),
    detail = new Group(),
    batches = new Map();
  const [ox, oy] = site.origin;
  group.position.set(ox, 0, -oy);
  group.add(detail);
  let owner = null;
  function part(x, y, z, w, d, h, color, angle = 0, key = "box") {
    if (!batches.has(key)) batches.set(key, []);
    const transform = new Matrix4()
      .makeRotationY(angle)
      .scale(new Vector3(w, h, d))
      .setPosition(x, z + h / 2, -y);
    batches.get(key).push({ transform, color, owner });
  }
  function beam(a, b, width, depth, color, key = "box") {
    const p = new Vector3(a[0], a[2], -a[1]),
      q = new Vector3(b[0], b[2], -b[1]),
      dir = q.clone().sub(p);
    const mat = new Matrix4().compose(
      p.lerp(q, 0.5),
      new Quaternion().setFromUnitVectors(up, dir.clone().normalize()),
      new Vector3(width, dir.length(), depth),
    );
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push({ transform: mat, color, owner });
  }
  function doorway(a, b, z, step) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    if (Math.hypot(dx, dy) < 4) return;
    const angle = Math.atan2(dy, dx),
      x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2;
    part(x, y, z + 0.15, 2.4, 0.27, step * 0.76, frame, angle, "near");
    part(x, y, z + step * 0.84, 3.8, 2.7, 0.23, roof, angle, "near");
  }
  function hall(x, y, w, d, h, base, top = roof) {
    part(x, y, 0, w, d, h, base);
    part(x, y, h, w + 0.8, d + 0.8, 0.45, top);
    doorway(
      [x - w / 2, y - d / 2],
      [x + w / 2, y - d / 2],
      0,
      h / Math.max(1, Math.round(h / 4)),
    );
  }
  for (const f of site.features) {
    const [x, y] = [f.p[0] - ox, f.p[1] - oy];
    owner = f.id;
    const top = f.h + 0.3;
    for (const [
      u,
      v,
      z,
      w,
      d,
      height,
      tint,
      angle = 0,
      shape = "box",
    ] of f.details || [])
      part(u, v, z, w, d, height, tint, (angle * Math.PI) / 180, shape);
    for (const [a, b, c, d, z, height, width, tint] of f.panels || []) {
      part(
        (a + c) / 2,
        (b + d) / 2,
        z,
        Math.hypot(c - a, d - b),
        width,
        height,
        tint,
        Math.atan2(d - b, c - a),
      );
    }
    for (const edge of f.cladding || []) {
      for (let i = 1; i < edge.length; i++) {
        const [a, b] = edge[i - 1],
          [c, d] = edge[i],
          angle = Math.atan2(d - b, c - a),
          len = Math.hypot(c - a, d - b);
        const base = f.terrace ? 0.35 : top * 0.16;
        part(
          (a + c) / 2,
          (b + d) / 2,
          base,
          len + 0.12,
          0.56,
          top - base - 0.58,
          f.terrace ? 0xb77860 : 0xb86b5b,
          angle,
        );
        const n = Math.floor(len / 3.1);
        for (let j = 0; j < n; j++) {
          const t = (j + 0.5) / n;
          part(
            a + (c - a) * t,
            b + (d - b) * t,
            base,
            0.27,
            0.86,
            top - base - 0.58,
            0x995846,
            angle,
            "near",
          );
        }
      }
    }
    for (const [width, points] of f.paths || []) {
      for (let i = 1; i < points.length; i++) {
        const [a, b] = points[i - 1],
          [c, d] = points[i];
        part(
          (a + c) / 2,
          (b + d) / 2,
          top + 0.02,
          Math.hypot(c - a, d - b) + 0.16,
          width,
          0.11,
          stone,
          Math.atan2(d - b, c - a),
        );
        if (i < points.length - 1)
          part(c, d, top + 0.015, width, width, 0.11, stone, 0, "round");
      }
    }
    for (const [u, v, w, d, count, degrees, kind] of f.arrays || []) {
      const angle = (degrees * Math.PI) / 180,
        shade =
          kind === "light" ? 0xc5cfd2 : kind === "sky" ? 0x91b5c8 : 0x506376;
      const height = kind === "light" ? 2.25 : 0.32;
      part(u, v, top, w + 0.5, d + 0.5, height, stone, angle);
      for (let j = 0; j < count; j++) {
        const offset = d * ((j + 0.5) / count - 0.5);
        part(
          u - offset * Math.sin(angle),
          v + offset * Math.cos(angle),
          top + height,
          w,
          d / count - 0.25,
          0.14,
          shade,
          angle,
        );
      }
      for (let j = 1; j < w / 5; j++) {
        const offset = j * 5 - w / 2;
        part(
          u + offset * Math.cos(angle),
          v + offset * Math.sin(angle),
          top + height + 0.14,
          0.1,
          d,
          0.08,
          concrete,
          angle,
          "near",
        );
      }
    }
    if (f.ramp) {
      const [ax, ay, bx, by, width] = f.ramp;
      group.add(
        tunnelRamp(
          f.rampLine || [
            [ax, ay],
            [bx, by],
          ],
          width,
          owner,
        ),
      );
    }
    if (f.oculus) {
      const [u, v, r] = f.oculus;
      part(u, v, top + 0.14, 2 * r, 2 * r, 0.6, roof, 0, "round");
      part(u, v, top + 0.75, 1.43 * r, 1.43 * r, 0.18, glass, 0, "round");
    }
    if (f.shell) {
      const [u, v, w, d] = f.shell;
      for (let j = 0; j < 36; j++) {
        const a = (j * Math.PI) / 18;
        beam(
          [u, v, top + 7],
          [
            u + w * Math.cos(a),
            v + d * Math.sin(a),
            top + 1.8 + 1.5 * Math.cos(3 * a),
          ],
          1.85,
          1.85,
          j % 2 ? 0xc78290 : 0xd99ca8,
        );
      }
    }
    if (f.platform && typeof f.platform === "object") {
      const { angle, length, width } = f.platform,
        a = (angle * Math.PI) / 180;
      part(x, y, 0.1, length, width, 0.19, stone, a);
      part(
        x + Math.sin(-a) * width * 0.42,
        y + Math.cos(a) * width * 0.42,
        0.3,
        length,
        0.14,
        0.03,
        0xeab54b,
        a,
      );
      part(x, y + length * 0.4, 0.25, 0.13, 0.13, 2.6, frame);
      part(x, y + length * 0.4, 2.25, 1.25, 0.18, 0.78, 0x197875);
    } else if (f.model === "arena") {
      hall(x, y + 6, 64, 60, 21, brick, concrete);
      part(x - 37.7, y, 0, 10.5, 94, f.platform - 1, brick);
      hall(x, y - 34, 65, 26, f.training, stone);
      hall(x, y + 42, 65, 11, f.lobby, glass);
      part(x, y + 6, 21.4, 68, 62, 1.6, roof);
      for (let i = -4; i <= 4; i++)
        for (let j = -4; j <= 4; j++) {
          part(x + i * 7, y + 6 + j * 6.4, 23, 6.3, 5.8, 0.38, 0xdba77d);
          part(
            x + i * 7,
            y + 6 + j * 6.4,
            23.38,
            5.95,
            5.4,
            0.16,
            Math.abs(i - j) < 2 && Math.abs(i + j) < 5 ? 0x708ea4 : 0xe4b284,
          );
        }
      for (const side of [-1, 1])
        for (let i = -3; i <= 3; i++) {
          const u = x + side * 33,
            v = y + 6 + i * 8.5;
          part(u, v, 0, 1.3, 1.4, 16, brick);
          for (const k of [-1, 1])
            beam([u, v, 13], [u, v + k * 4.1, 22], 0.9, 0.9, brick);
        }
      for (let i = -7; i <= 7; i++)
        part(x + i * 4.3, y - 24.4, 14, 0.95, 1, 7.9, brick);
      for (let i = -6; i <= 6; i++)
        part(x + i * 4.7, y - 34, 14.3, 0.55, 23, 0.35, concrete);
    } else if (f.model === "complex") {
      hall(x + 34, y - 2, 84, 97, 8, stone);
      hall(x - 54, y + 1, 68, 58, 6, stone);
      part(x - 15, y, 6.03, 10.5, 24, 0.42, 0xbab3a2);
      for (const side of [-1, 1]) {
        for (const offset of [-4.3, 4.3])
          part(x - 15 + offset, y + side * 9, 0, 0.65, 0.65, 6.05, concrete);
        for (const edge of [-20, -10]) {
          part(x + edge, y + side * 8.5, 7.45, 0.14, 7, 0.13, frame);
          for (let j = 0; j <= 5; j++)
            part(
              x + edge,
              y + side * (5 + j * 1.4),
              6.45,
              0.12,
              0.12,
              1,
              frame,
            );
        }
        part(x - 13, y + side * 5, 7.31, 5, 0.16, 0.18, frame);
      }
      for (let j = 0; j < 11; j++)
        part(
          x - 12.1 + j * 0.38,
          y,
          6.45,
          0.4,
          9.8,
          (j + 1) * 0.18,
          j % 2 ? stone : concrete,
        );
      hall(x + 32, y + 33, 66, 32, 9, frame);
      part(x + 32, y - 10, 8.4, 76, 71, 9.4, brick);
      part(x + 32, y - 10, 17.8, 80, 74, 1.1, 0x8e4334);
      part(x + 33.5, y - 10, 19, 88, 84, 5, 0xc65b3f, 0, "canopy");
      part(x + 33.5, y - 10, 18.9, 36, 24, 0.42, 0x8ba9bb);
      for (let j = -5; j <= 5; j++)
        part(
          x + 33.5 + j * 3.3,
          y - 10,
          19.32,
          0.18,
          15.2 + 5.9 * (j / 5) ** 2,
          0.09,
          concrete,
          0,
          "near",
        );
      for (let j = -3; j <= 3; j++)
        part(
          x + 33.5,
          y - 10 + j * 3,
          19.32,
          26 + 4 * (j / 3) ** 2,
          0.18,
          0.09,
          concrete,
          0,
          "near",
        );
      for (let i = -6; i <= 6; i++)
        beam(
          [x + 32 + i * 0.65, y - 56, 0.3],
          [x + 32 + i * 2.55, y - 51, 20],
          0.55,
          0.65,
          0x954132,
        );
      part(x - 49, y + 3, 6.4, 46, 46, 5.8, 0x808f9e, 0, "round");
      part(x - 49, y + 3, 12.2, 46.6, 46.6, 0.55, 0x9ba9bb, 0, "round");
      part(x - 49, y + 3, 12.75, 16, 16, 0.45, 0xb7d4e0, 0, "round");
      for (let j = 0; j < 24; j++) {
        const a = (j * Math.PI) / 12;
        part(
          x - 49 + Math.cos(a) * 15.5,
          y + 3 + Math.sin(a) * 15.5,
          12.75,
          14.8,
          0.12,
          0.09,
          0x8296a6,
          a,
          "near",
        );
      }
      for (let j = -7; j <= 7; j++)
        part(x + 32 + j * 4.5, y + 38, 9.45, 3.1, 26, 1.7, roof);
      for (let j = 0; j < 25; j++)
        part(x - 87 + j * 2.8, y - 28.3, 0.3, 0.62, 1, 6.1, roof);
    } else if (f.model === "portal" && f.source) {
      const a = (f.angle * Math.PI) / 180,
        w = f.span;
      for (const side of [-1, 1]) {
        const u = side * (w / 2 - 2.2);
        part(
          x + u * Math.cos(a),
          y + u * Math.sin(a),
          0,
          4.4,
          4.6,
          f.h,
          stone,
          a,
        );
      }
      part(x, y, f.h - 3.5, w, 4.6, 3.5, stone, a);
    } else if (f.kind === "walkway" && f.poly) {
      for (const [ring] of f.poly)
        for (const i of [0, 2]) {
          const [a, b] = ring[i],
            [c, d] = ring[i + 1];
          beam(
            [a - ox, b - oy, f.h + 0.42],
            [c - ox, d - oy, f.h + 0.42],
            0.42,
            0.88,
            stone,
          );
        }
    } else if (
      f.kind === "building" &&
      f.poly &&
      f.how !== "landmark" &&
      !f.volumes
    ) {
      const h = f.h + 0.35,
        levels = f.lv || Math.max(1, Math.round(h / 3.7));
      for (const [a, b, c, d, height, depth] of f.entrances || []) {
        const angle = Math.atan2(d - b, c - a),
          width = Math.hypot(c - a, d - b);
        const bay = (u, v, z, w, l, h, color) =>
          part(
            (a + c) / 2 + u * Math.cos(angle) - v * Math.sin(angle),
            (b + d) / 2 + u * Math.sin(angle) + v * Math.cos(angle),
            z,
            w,
            l,
            h,
            color,
            angle,
          );
        bay(0, -depth / 2, height, width, depth + 0.5, 0.45, stone);
        bay(0, -0.32, 0.3, width * 0.63, 0.75, height - 0.3, frame);
        for (const sign of [-1, 1])
          bay(
            sign * (width / 2 - 0.65),
            -depth + 0.5,
            0.2,
            0.7,
            0.7,
            height,
            stone,
          );
      }
      if (f.solarRoof || f.roofFrame) {
        const xs = f.poly[0][0].map((p) => p[0]),
          ys = f.poly[0][0].map((p) => p[1]);
        const w = Math.max(...xs) - Math.min(...xs) - 5,
          d = Math.max(...ys) - Math.min(...ys) - 5;
        if (f.solarRoof)
          for (let j = -2; j <= 2; j++)
            part(
              x,
              y + (j * d) / 6,
              h + 0.17,
              w * 0.76,
              d / 8,
              0.22,
              frame,
              0,
              "near",
            );
        if (f.roofFrame) {
          for (const side of [-1, 1])
            part(x, y + (side * d) / 2, h + 1.8, w, 0.7, 0.65, roof);
          for (let j = -5; j <= 5; j++) {
            part(x + (j * w) / 10, y, h + 1.8, 0.6, d, 0.55, roof);
            for (const side of [-1, 1])
              part(
                x + (j * w) / 10,
                y + (side * d) / 2,
                h,
                0.6,
                0.6,
                1.8,
                roof,
              );
          }
        }
      }
      for (const poly of f.poly) {
        let longest = 0,
          entry = 0;
        const ring = poly[0];
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i],
            b = ring[(i + 1) % ring.length],
            l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l > longest) {
            longest = l;
            entry = i;
          }
        }
        for (const edge of poly)
          for (let i = 0; i < edge.length; i++) {
            const a = edge[i],
              b = edge[(i + 1) % edge.length];
            const u = [a[0] - ox, a[1] - oy],
              v = [b[0] - ox, b[1] - oy];
            if (!f.entrances && !f.terrace && edge === ring && i === entry)
              doorway(u, v, 0.3, (h - 0.3) / levels);
            if (Math.hypot(u[0] - v[0], u[1] - v[1]) > 1)
              beam([...u, h + 0.2], [...v, h + 0.2], 0.35, 0.35, stone, "near");
          }
      }
    }
  }
  owner = null;
  const plan = site.architecture || {};
  for (const [x, y, r] of plan.junctions || []) {
    owner = plan.walks[0].owner;
    part(x, y, 5.35, 2 * r, 2 * r, 0.96, stone, 0, "round");
    part(x, y, 6.31, r * 1.6, r * 1.6, 0.1, 0xd4c2a5, 0, "round");
    part(x, y, 6.42, r * 0.48, r * 0.48, 0.21, lawn, 0, "round");
  }
  for (const path of plan.walks || []) {
    owner = path.owner;
    const { points, width: w, level: z, glass: covered, arch, green } = path;
    let distance = 0,
      lastPier = -Infinity;
    const length = points
      .slice(1)
      .reduce(
        (sum, [x, y], i) =>
          sum + Math.hypot(x - points[i][0], y - points[i][1]),
        0,
      );
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        [c, d] = points[i],
        dx = c - a,
        dy = d - b,
        L = Math.hypot(dx, dy),
        theta = Math.atan2(dy, dx);
      const run = (u, v, h, l, width, t, color, key) =>
        part(
          a + (u * dx - v * dy) / L,
          b + (u * dy + v * dx) / L,
          h,
          l,
          width,
          t,
          color,
          theta,
          key,
        );
      const start = distance;
      distance += L;
      if (path.ramp) {
        const h = (z * start) / length,
          rise = (z * L) / length;
        const n = Math.ceil(L / 1.5);
        for (let k = 0; k < n; k++) {
          const u = ((k + 0.5) * L) / n,
            top = h + (rise * (k + 0.5)) / n;
          run(u, 0, top - 0.5, L / n + 0.4, w, 0.5, stone);
          for (const side of [-1, 1])
            run(
              u,
              side * (w / 2 - 0.1),
              top,
              L / n + 0.35,
              0.2,
              0.95,
              concrete,
            );
        }
        continue;
      }
      run(L / 2, 0, z - 0.95, L + 1, w, 0.95, stone);
      if (!green && !covered) run(L / 2, 0, z, L, w * 0.65, 0.08, 0xd4c2a5);
      if (!covered)
        for (const u of [0, L])
          part(
            a + (dx * u) / L,
            b + (dy * u) / L,
            z - 0.93,
            w,
            w,
            0.93,
            stone,
            0,
            "round",
          );
      if (green) run(L / 2, 0, z, L, w * 0.58, 0.12, lawn);
      if (covered)
        for (const side of [-1, 1])
          run(L / 2, side * (w / 2 - 0.22), z, L, 0.36, 3.6, stone);
      if (covered) {
        run(L / 2, 0, z + 3.6, L, w, 0.45, roof);
      } else {
        const n = Math.ceil(L / 18);
        for (let j = 0; j < n; j++) {
          const u = (L * j) / n;
          if (start + u - lastPier < 9) continue;
          lastPier = start + u;
          run(u, 0, 0, 1.6, 1.8, z - 0.7, concrete);
          if (arch)
            for (const side of [-1, 1])
              for (let k = 0; k < 5; k++) {
                if (side < 0 && !j) continue;
                const t = (k + 0.5) / 5;
                run(
                  u + (side * t * L) / (2 * n),
                  0,
                  z - 1 - 3.9 * (1 - t) ** 2,
                  L / (10 * n) + 0.12,
                  w * 0.74,
                  4 * (1 - t) ** 2 + 0.2,
                  stone,
                );
              }
        }
      }
    }
  }
  owner = null;
  for (const [x, y, angle, width, z, id] of plan.stairs || []) {
    owner = id ?? null;
    const a = (angle * Math.PI) / 180,
      n = Math.round(z / 0.18);
    for (let i = 0; i < n; i++) {
      const d = i * 0.39;
      part(
        x + d * Math.sin(a),
        y + d * Math.cos(a),
        0,
        width,
        0.41,
        z * (1 - i / n),
        i % 2 ? concrete : stone,
        -a,
      );
    }
    for (const side of width > 10 ? [-1, 0, 1] : [-1, 1]) {
      const u = x + ((side * width) / 2) * Math.cos(a),
        v = y - ((side * width) / 2) * Math.sin(a);
      beam(
        [u, v, z + 0.9],
        [u + n * 0.39 * Math.sin(a), v + n * 0.39 * Math.cos(a), 0.9],
        0.23,
        0.23,
        frame,
      );
    }
  }
  owner = null;
  for (const [x, y, z] of plan.lifts || []) {
    part(x, y, 0, 3.7, 3.7, z + 3.6, glass);
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        part(x + i * 1.8, y + j * 1.8, 0, 0.28, 0.28, z + 3.6, frame);
    part(x, y, z + 3.6, 4, 4, 0.4, roof);
  }
  for (const surface of site.surfaces) {
    if (!surface.courts && !surface.infield && !surface.goals) continue;
    owner = surface.id;
    const ring = surface.poly[0][surface.infield ? 1 : 0].map(([x, y]) => [
      x - ox,
      y - oy,
    ]);
    const xs = ring.map((p) => p[0]),
      ys = ring.map((p) => p[1]);
    const w = Math.max(...xs) - Math.min(...xs),
      d = Math.max(...ys) - Math.min(...ys),
      x = Math.min(...xs) + w / 2,
      y = Math.min(...ys) + d / 2;
    if (surface.infield) {
      const r = w / 2;
      const half = d / 2 - r;
      for (let lane = 1; lane <= 7; lane++) {
        const radius = r + lane * 1.22;
        for (const sign of [-1, 1]) {
          part(x + sign * radius, y, 0.236, 0.095, d - 2 * r, 0.012, 0xfff4de);
          for (let j = 0; j < 48; j++) {
            const a = ((j + 0.5) * Math.PI) / 48;
            part(
              x + Math.cos(a) * radius,
              y + sign * (half + Math.sin(a) * radius),
              0.236,
              (Math.PI * radius) / 48 + 0.02,
              0.095,
              0.012,
              0xfff4de,
              sign * (a + Math.PI / 2),
            );
          }
        }
      }
      for (const side of [-1, 1])
        part(
          x,
          y + side * (d / 2 - r),
          0.12,
          w,
          w,
          0.053,
          0x9ccc9a,
          0,
          "round",
        );
      part(x, y, 0.12, w, d - w, 0.053, 0x9ccc9a);
      continue;
    }
    if (surface.goals) {
      part(x, y, 0.194, w, d, 0.014, 0x9ccc9a);
      for (const side of [-1, 1]) {
        const v = y + side * (d / 2 - 0.55);
        for (const sign of [-1, 1])
          part(x + sign * 3.66, v, 0.25, 0.16, 0.16, 2.45, 0xffffff);
        part(x, v, 2.69, 7.5, 0.16, 0.16, 0xffffff);
        for (let i = -8; i <= 8; i++)
          part(
            x + i * 0.44,
            v + side * 1.4,
            0.25,
            0.045,
            0.045,
            2.12,
            0xeaf3ef,
            0,
            "near",
          );
        for (let i = 1; i <= 5; i++)
          part(
            x,
            v + side * 1.4,
            0.25 + i * 0.42,
            7.25,
            0.04,
            0.04,
            0xeaf3ef,
            0,
            "near",
          );
        for (const end of [-3.6, 0, 3.6])
          beam(
            [x + end, v, 2.7],
            [x + end, v + side * 1.4, 2.37],
            0.08,
            0.08,
            0xffffff,
          );
      }
      continue;
    }
    const vertical = surface.axis,
      spacing = (vertical ? w : d) / surface.courts;
    const basketball = surface.sport === "basketball",
      tennis = surface.sport === "tennis";
    const half = Math.min(
        spacing * 0.45,
        basketball ? 7.5 : tennis ? 5.49 : 3.05,
      ),
      len = Math.min(
        (vertical ? d : w) * 0.465,
        basketball ? 14 : tennis ? 11.89 : 6.7,
      );
    for (let j = 0; j < surface.courts; j++) {
      const offset = spacing * (j + 0.5 - surface.courts / 2);
      const box = (a, b, z, l, t, h, color, key) =>
        part(
          x + (vertical ? a + offset : b),
          y + (vertical ? b : a + offset),
          z,
          vertical ? l : t,
          vertical ? t : l,
          h,
          color,
          0,
          key,
        );
      const line = (a, b, l, t) => box(a, b, 0.31, l, t, 0.012, 0xf8f8ea);
      box(
        0,
        0,
        0.265,
        half * 2 + 0.78,
        len * 2 + 0.8,
        0.035,
        basketball ? 0x539bc2 : tennis ? 0x4c9e86 : 0x519b99,
      );
      line(0, 0, 2 * half, 0.12);
      for (const s of [-1, 1]) {
        line(0, s * len, half * 2, 0.13);
        line(s * half, 0, 0.13, len * 2);
        if (!basketball) {
          line(s * half * 0.76, 0, 0.1, len * 2);
          line(0, s * len * (tennis ? 0.54 : 0.3), half * 1.52, 0.11);
          box(
            s * (half + 0.24),
            0,
            0.3,
            0.12,
            0.12,
            tennis ? 1.1 : 1.55,
            frame,
          );
        } else {
          box(0, s * (len + 0.3), 0.3, 0.25, 0.25, 3.5, frame);
          box(0, s * (len - 0.25), 3.5, 0.18, 1.25, 0.18, frame);
          box(0, s * (len - 0.83), 3.16, 1.85, 0.15, 1.08, stone);
          box(0, s * (len - 1.2), 3.33, 0.63, 0.63, 0.12, 0xe56332, "round");
          line(0, s * (len - 5.8), 4.9, 0.12);
          for (const end of [-1, 1])
            line(end * 2.45, s * (len - 2.9), 0.12, 5.8);
          if (s > 0)
            for (let i = 0; i < 32; i++) {
              const a = (Math.PI * i) / 16;
              part(
                x + (vertical ? offset : 0) + Math.cos(a) * 1.8,
                y + (vertical ? 0 : offset) + Math.sin(a) * 1.8,
                0.31,
                0.37,
                0.13,
                0.015,
                0xffffff,
                a + Math.PI / 2,
                "near",
              );
            }
        }
      }
      if (!basketball) {
        line(0, 0, 0.11, len * (tennis ? 1.08 : 2));
        const top = tennis ? 1.36 : 1.85;
        box(0, 0, top, 2 * half + 0.5, 0.085, 0.09, stone);
        for (let i = 0; i < 5; i++)
          box(
            0,
            0,
            top - 0.14 * (1 + i),
            2 * half + 0.5,
            0.045,
            0.04,
            frame,
            "near",
          );
      }
    }
  }
  const material = new MeshStandardMaterial({ roughness: 0.88 });
  for (const [key, items] of batches) {
    const mesh = new InstancedMesh(
      key === "canopy"
        ? canopy()
        : key === "round"
          ? new CylinderGeometry(0.5, 0.5, 1, 36)
          : new BoxGeometry(),
      material,
      items.length,
    );
    mesh.userData.owners = items.map((v) => v.owner);
    items.forEach(({ transform, color }, i) => {
      mesh.setMatrixAt(i, transform);
      mesh.setColorAt(i, new Color(color));
    });
    mesh.castShadow = key !== "near";
    mesh.receiveShadow = true;
    (key === "near" ? detail : group).add(mesh);
  }
  return { group, detail };
}
