import type {
  Camera,
  Point,
  Polygon,
  Projection,
  Ring,
} from "@life-ustc/campus-map";

export const clamp = (x: number, a: number, b: number) =>
  Math.max(a, Math.min(x, b));
export const pointerPosition = (
  e: MouseEvent,
  r: Pick<DOMRect, "left" | "top">,
): Point => [e.clientX - r.left, e.clientY - r.top];

// Decode alone can defer pixel preparation to the first pan. Rasterize at
// native resolution once and keep the themed canvas as the only tile source.
export function prepareTile(image: HTMLImageElement, dark: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const c = canvas.getContext("2d");
  if (!c) throw Error("Canvas rendering is unavailable");
  c.drawImage(image, 0, 0);
  if (!dark) return canvas;
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = "rgba(12, 26, 32, 0.74)";
  c.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

export function insideRing(x: number, y: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a)
      inside = !inside;
  }
  return inside;
}
export function edgeDistanceSquared(
  x: number,
  y: number,
  ring: Ring,
  vertical: number,
  closed = true,
) {
  let best = Infinity;
  for (
    let i = closed ? 0 : 1, j = closed ? ring.length - 1 : 0;
    i < ring.length;
    j = i++
  ) {
    const [a, b] = ring[j],
      [c, d] = ring[i];
    const dx = c - a,
      dy = (d - b) * vertical,
      u = x - a,
      v = (y - b) * vertical;
    const t = clamp((u * dx + v * dy) / (dx * dx + dy * dy || 1), 0, 1);
    best = Math.min(best, (u - t * dx) ** 2 + (v - t * dy) ** 2);
  }
  return best;
}
export function makePoly(
  ctx: CanvasRenderingContext2D,
  poly: Polygon,
  proj: Projection,
) {
  ctx.beginPath();
  for (const ring of poly) {
    for (let j = 0; j < ring.length; j++) {
      const q = proj(ring[j]);
      if (!j) ctx.moveTo(...q);
      else ctx.lineTo(...q);
    }
    ctx.closePath();
  }
}
export function project(v: Camera, [x, y]: Point, h = 0): Point {
  return [
    v.w / 2 + (x - v.cx) * v.zoom,
    v.h / 2 + ((v.cy - y) * Math.cos(v.tilt) - h * Math.sin(v.tilt)) * v.zoom,
  ];
}
// All layers use the same north-up orthographic projection at a fixed tilt.
export function placement(
  v: Camera,
  image: Pick<Camera, "cx" | "cy" | "w" | "h" | "zoom">,
) {
  const k = v.zoom / image.zoom;
  const [x, y] = project(v, [image.cx, image.cy]);
  const w = image.w * k,
    h = image.h * k;
  return { x: x - w / 2, y: y - h / 2, w, h, k };
}
export function transform({ x, y, k }: { x: number; y: number; k: number }) {
  return "translate3d(" + x + "px," + y + "px,0) scale(" + k + ")";
}
