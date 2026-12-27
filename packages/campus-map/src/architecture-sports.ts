import { frame, type StructureBatch, stone } from "./architecture-batch";
import type { ShapeKey } from "./architecture-types";
import type { CampusSurface, Point } from "./types";

export function addSportsSurfaces(
  surfaces: CampusSurface[],
  [ox, oy]: Point,
  { setOwner, part, beam }: StructureBatch,
) {
  for (const surface of surfaces) {
    if (!surface.courts && !surface.infield && !surface.goals) continue;
    setOwner(surface.id);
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
    const courts = surface.courts;
    if (!courts) continue;
    const vertical = surface.axis,
      spacing = (vertical ? w : d) / courts;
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
    for (let j = 0; j < courts; j++) {
      const offset = spacing * (j + 0.5 - courts / 2);
      const box = (
        a: number,
        b: number,
        z: number,
        l: number,
        t: number,
        h: number,
        color: number,
        key?: ShapeKey,
      ) =>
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
      const line = (a: number, b: number, l: number, t: number) =>
        box(a, b, 0.31, l, t, 0.012, 0xf8f8ea);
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
}
