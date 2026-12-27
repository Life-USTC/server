import type { Camera, Campus } from "./types";

export const tiltAngle = 0.57;
export function tileFrame(site: Pick<Campus, "extent">): Camera {
  const [l, b, r, t] = site.extent,
    margin = 85;
  const zoom = Math.min(1.55, 1536 / (Math.max(r - l, t - b) + margin * 2));
  return {
    w: Math.ceil((r - l + margin * 2) * zoom),
    h: Math.ceil((t - b + margin * 2) * zoom * Math.cos(tiltAngle)),
    cx: (l + r) / 2,
    cy: (b + t) / 2,
    zoom,
    theta: 0,
    tilt: tiltAngle,
  };
}
