import type { Group } from "three";
import {
  concrete,
  frame,
  glass,
  roof,
  type StructureBatch,
  stone,
} from "./architecture-batch";
import { addArena, addSportsComplex } from "./architecture-landmarks";
import { tunnelRamp } from "./tunnel-ramp";
import type { CampusFeature, Point } from "./types";

export function featureStructures(
  [ox, oy]: Point,
  group: Group,
  { part, beam }: Pick<StructureBatch, "part" | "beam">,
) {
  const doorway = (a: Point, b: Point, z: number, step: number) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    if (Math.hypot(dx, dy) < 4) return;
    const angle = Math.atan2(dy, dx),
      x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2;
    part(x, y, z + 0.15, 2.4, 0.27, step * 0.76, frame, angle, "near");
    part(x, y, z + step * 0.84, 3.8, 2.7, 0.23, roof, angle, "near");
  };
  const hall = (
    x: number,
    y: number,
    w: number,
    d: number,
    h: number,
    base: number,
    top = roof,
  ) => {
    part(x, y, 0, w, d, h, base);
    part(x, y, h, w + 0.8, d + 0.8, 0.45, top);
    doorway(
      [x - w / 2, y - d / 2],
      [x + w / 2, y - d / 2],
      0,
      h / Math.max(1, Math.round(h / 4)),
    );
  };

  return (f: CampusFeature) => {
    const [x, y] = [f.p[0] - ox, f.p[1] - oy];
    const height = f.h ?? 0;
    const top = height + 0.3;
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
          f.id,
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
      addArena(
        [x, y],
        typeof f.platform === "number" ? f.platform : 1,
        f.training ?? 0,
        f.lobby ?? 0,
        { part, beam, hall },
      );
    } else if (f.model === "complex") {
      addSportsComplex([x, y], { part, beam, hall });
    } else if (f.model === "portal" && f.source) {
      const a = ((f.angle ?? 0) * Math.PI) / 180,
        w = f.span ?? 0;
      for (const side of [-1, 1]) {
        const u = side * (w / 2 - 2.2);
        part(
          x + u * Math.cos(a),
          y + u * Math.sin(a),
          0,
          4.4,
          4.6,
          height,
          stone,
          a,
        );
      }
      part(x, y, height - 3.5, w, 4.6, 3.5, stone, a);
    } else if (f.kind === "walkway" && f.poly) {
      for (const [ring] of f.poly)
        for (const i of [0, 2]) {
          const [a, b] = ring[i],
            [c, d] = ring[i + 1];
          beam(
            [a - ox, b - oy, height + 0.42],
            [c - ox, d - oy, height + 0.42],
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
      const h = height + 0.35,
        levels = f.lv || Math.max(1, Math.round(h / 3.7));
      for (const [a, b, c, d, height, depth] of f.entrances || []) {
        const angle = Math.atan2(d - b, c - a),
          width = Math.hypot(c - a, d - b);
        const bay = (
          u: number,
          v: number,
          z: number,
          w: number,
          l: number,
          h: number,
          color: number,
        ) =>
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
            const u: Point = [a[0] - ox, a[1] - oy];
            const v: Point = [b[0] - ox, b[1] - oy];
            if (!f.entrances && !f.terrace && edge === ring && i === entry)
              doorway(u, v, 0.3, (h - 0.3) / levels);
            if (Math.hypot(u[0] - v[0], u[1] - v[1]) > 1)
              beam([...u, h + 0.2], [...v, h + 0.2], 0.35, 0.35, stone, "near");
          }
      }
    }
  };
}
