import {
  concrete,
  frame,
  glass,
  lawn,
  roof,
  type StructureBatch,
  stone,
} from "./architecture-batch";
import type { ArchitecturePlan, ShapeKey } from "./architecture-types";

export function addCampusConnections(
  plan: ArchitecturePlan,
  { setOwner, part, beam }: StructureBatch,
) {
  for (const [x, y, r] of plan.junctions || []) {
    setOwner(plan.walks?.[0]?.owner ?? null);
    part(x, y, 5.35, 2 * r, 2 * r, 0.96, stone, 0, "round");
    part(x, y, 6.31, r * 1.6, r * 1.6, 0.1, 0xd4c2a5, 0, "round");
    part(x, y, 6.42, r * 0.48, r * 0.48, 0.21, lawn, 0, "round");
  }
  for (const path of plan.walks || []) {
    setOwner(path.owner);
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
      const run = (
        u: number,
        v: number,
        h: number,
        l: number,
        width: number,
        t: number,
        color: number,
        key?: ShapeKey,
      ) =>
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
  setOwner(null);
  for (const [x, y, angle, width, z, id] of plan.stairs || []) {
    setOwner(id ?? null);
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
  setOwner(null);
  for (const [x, y, z] of plan.lifts || []) {
    part(x, y, 0, 3.7, 3.7, z + 3.6, glass);
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        part(x + i * 1.8, y + j * 1.8, 0, 0.28, 0.28, z + 3.6, frame);
    part(x, y, z + 3.6, 4, 4, 0.4, roof);
  }
}
