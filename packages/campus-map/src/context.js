// Generalised public street context. Not a path-finding graph.
import { bounds, intersects } from "./world.js";

const detailZoom = 0.1;
const lightPalette = {
  park: "#d4e7d1",
  water: "#bcdce9",
  river: "#c7dfea",
  nearbyWater: "#c3dde8",
  green: "#d7e8d4",
  building: "#dce5df",
  street: "#ffffff",
  mainRoad: "#fbfaf3",
  campusCasing: "#cad8d0",
  cityCasing: "#dbe5dd",
  labelHalo: "#f6faf5e6",
  label: {
    metro: "#547895",
    road: "#788d83",
    water: "#52819a",
    park: "#598463",
  },
};
const darkPalette = {
  park: "#253932",
  water: "#19374b",
  river: "#254863",
  nearbyWater: "#1b3a4e",
  green: "#294037",
  building: "#26363d",
  street: "#3a4e54",
  mainRoad: "#4f646b",
  campusCasing: "#2b3d44",
  cityCasing: "#23343c",
  labelHalo: "#121e24e6",
  label: {
    metro: "#a4c3e0",
    road: "#bbcacc",
    water: "#a6cadf",
    park: "#aecbb9",
  },
};

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export class ContextMap {
  constructor(canvas, data, nearby) {
    this.canvas = canvas;
    this.c = canvas.getContext("2d");
    this.data = data;
    if (nearby) this.setNearby(nearby);
    for (const [, , g] of data.roads) g.rect = bounds(g);
    for (const r of data.rivers) r.rect = bounds(r);
    for (const [, , g] of data.zones) g.rect = bounds(g[0]);
  }
  needsNearby(scale) {
    return scale > detailZoom && !this.nearby;
  }
  setNearby(nearby) {
    for (const layer of [nearby.buildings, nearby.greens, nearby.streets]) {
      for (const row of layer) {
        const line = row.at(-1);
        line.rect = bounds(line);
      }
    }
    this.nearby = nearby;
    this.motion = null;
  }
  motionPaths(left, low, right, high) {
    // Keep one padded frame. Small pans reuse its paths, while zooming in
    // eventually drops geometry from the wider view.
    const cached = this.motion;
    const width = right - left,
      height = high - low;
    if (
      cached &&
      left >= cached.left &&
      low >= cached.low &&
      right <= cached.right &&
      high <= cached.high &&
      cached.width <= width * 2 &&
      cached.height <= height * 2
    )
      return cached.paths;
    const dx = width / 4,
      dy = height / 4;
    const frame = [left - dx, low - dy, right + dx, high + dy];
    const paths = new Map();
    const { data, nearby } = this;
    const append = (key, points, close = false) => {
      if (!paths.has(key)) paths.set(key, new Path2D());
      const path = paths.get(key);
      for (let i = 0; i < points.length; i++) {
        const [x, y] = points[i];
        if (i) path.lineTo(x, y);
        else path.moveTo(x, y);
      }
      if (close) path.closePath();
    };
    for (const [type, , line] of data.roads)
      if (intersects(line.rect, frame)) append(type, line);
    for (const line of data.rivers)
      if (intersects(line.rect, frame)) append("river", line);
    for (const [kind, , g] of data.zones) {
      // Preserve all rings of intersecting polygons, including holes.
      if (!intersects(g.rect, frame)) continue;
      for (const ring of g) append(`zone-${kind}`, ring, true);
    }
    for (const [, water, g] of nearby?.greens || [])
      if (intersects(g.rect, frame)) append(water ? "water" : "green", g, true);
    for (const [, g] of nearby?.buildings || [])
      if (intersects(g.rect, frame)) append("building", g, true);
    for (const [, minor, , g] of nearby?.streets || [])
      if (intersects(g.rect, frame)) append(minor ? "minor" : "street", g);
    this.motion = {
      left: frame[0],
      low: frame[1],
      right: frame[2],
      high: frame[3],
      width,
      height,
      paths,
    };
    return paths;
  }
  paint(
    w,
    h,
    p,
    scale,
    excluded = [],
    campus = false,
    moving = false,
    surface = null,
  ) {
    const cn = surface || this.canvas,
      c = surface ? surface.getContext("2d") : this.c,
      dpr = surface ? 1 : Math.min(devicePixelRatio || 1, 2),
      palette = this.dark ? darkPalette : lightPalette;
    if (cn.width !== Math.round(w * dpr) || cn.height !== Math.round(h * dpr)) {
      cn.width = Math.round(w * dpr);
      cn.height = Math.round(h * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    c.clearRect(0, 0, w, h);
    const [ox, oy] = p([0, 0]),
      zy = oy - p([0, 1])[1];
    // Include half of the widest road (19px), its casing and antialiasing.
    const left = (-12 - ox) / scale,
      right = (w + 12 - ox) / scale,
      low = (oy - h - 12) / zy,
      high = (oy + 12) / zy;
    if (moving && scale < 2) {
      const paths = this.motionPaths(left, low, right, high);
      c.save();
      c.translate(ox, oy);
      c.scale(scale, -zy);
      c.lineCap = "round";
      c.lineJoin = "round";
      c.globalAlpha = campus ? 0.78 : 1;
      const fill = (k, color) => {
        const path = paths.get(k);
        if (path) {
          c.fillStyle = color;
          c.fill(path, "evenodd");
        }
      };
      const stroke = (k, color, size) => {
        const path = paths.get(k);
        if (path) {
          c.strokeStyle = color;
          c.lineWidth = size / scale;
          c.stroke(path);
        }
      };
      fill("zone-park", palette.park);
      fill("zone-water", palette.water);
      stroke(
        "river",
        palette.river,
        Math.min(campus ? 12 : 6, Math.max(1.1, scale * 16)),
      );
      if (scale > detailZoom) {
        c.globalAlpha = Math.min(1, (scale - detailZoom) * 5.1);
        fill("water", palette.nearbyWater);
        fill("green", palette.green);
        fill("building", palette.building);
        stroke(
          "street",
          palette.street,
          Math.max(0.85, Math.min(14, 6 * scale)),
        );
        if (scale > 0.22)
          stroke("minor", palette.street, Math.min(14, 3 * scale));
      }
      c.globalAlpha = campus ? 0.8 : 1;
      for (let j = 4; j >= 0; j--) {
        if (!campus && scale < 0.08 && j === 4) continue;
        const width = campus
          ? Math.max(2, Math.min(19, scale * [14, 12, 10, 8, 6][j]))
          : Math.max(
              1.1,
              Math.min(
                8,
                scale * [28, 23, 19, 13, 9][j] + [2.1, 1.9, 1.5, 0.85, 0.5][j],
              ),
            );
        stroke(j, j <= 1 ? palette.mainRoad : palette.street, width);
      }
      c.restore();
      return;
    }
    const inView = ([x, y, u, v]) =>
      x < right && u > left && y < high && v > low;
    function strokePath(points, close = false) {
      if (!points.length) return;
      c.moveTo(...points[0]);
      for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
      if (close) c.closePath();
    }
    const small = w < 520;
    if (!moving)
      c.font = `500 ${small ? 9 : 11}px "Noto Sans CJK SC",sans-serif`;
    const labels = [],
      blocked = [...excluded];
    c.lineCap = "round";
    c.lineJoin = "round";
    c.globalAlpha = campus ? 0.78 : 1;
    for (const [kind, name, g] of this.data.zones) {
      if (!inView(g.rect)) continue;
      const contour = g[0].map(p),
        [x, y, u, v] = bounds(contour);
      if (u - x < 2 || v - y < 2) continue;
      c.beginPath();
      strokePath(contour, true);
      for (const hole of g.slice(1)) strokePath(hole.map(p), true);
      c.fillStyle = kind === "park" ? palette.park : palette.water;
      c.fill("evenodd");
      if (!moving && name && !campus && u - x > 26) {
        const label = this.displayName?.(name) || name;
        labels.push([label, (x + u) / 2, (y + v) / 2, 0, kind, 0]);
      }
    }
    c.strokeStyle = palette.river;
    c.lineWidth = Math.min(campus ? 12 : 6, Math.max(1.1, scale * 16));
    c.beginPath();
    for (const g of this.data.rivers) if (inView(g.rect)) strokePath(g.map(p));
    c.stroke();
    if (scale > detailZoom && this.nearby) {
      const detail = this.nearby;
      c.globalAlpha = Math.min(1, (scale - detailZoom) * 5.1);
      const fillPoly = (g, col) => {
        if (!inView(g.rect)) return;
        c.fillStyle = col;
        c.beginPath();
        strokePath(g.map(p), true);
        c.fill();
      };
      for (const [, water, g] of detail.greens)
        fillPoly(g, water ? palette.nearbyWater : palette.green);
      for (const [, g] of detail.buildings) fillPoly(g, palette.building);
      c.strokeStyle = palette.street;
      for (const [, minor, , g] of detail.streets) {
        if (!inView(g.rect) || (minor && scale < 0.22)) continue;
        c.beginPath();
        strokePath(g.map(p));
        c.lineWidth = Math.max(0.85, Math.min(14, (minor ? 3 : 6) * scale));
        c.stroke();
      }
      c.globalAlpha = campus ? 0.8 : 1;
    }
    const roads = [[], [], [], [], []];
    for (const [type, name, g] of this.data.roads) {
      if (!inView(g.rect) || (!campus && scale < 0.08 && type === 4)) continue;
      const line = g.map(p);
      roads[type].push(line);
      if (moving || !name) continue;
      const label = this.displayName?.(name) || name;
      // Translated names use their measured width to fit along a segment.
      const width =
        label === name
          ? name.length * (small ? 8.5 : 10)
          : c.measureText(label).width;
      for (let i = 0; i < line.length - 1; i++) {
        const start = line[i],
          end = line[i + 1],
          d = distance(start, end);
        if (d < width + 10) continue;
        for (const ratio of d > 180 ? [0.5, 0.25, 0.75] : [0.5]) {
          const x = start[0] + ratio * (end[0] - start[0]),
            y = start[1] + ratio * (end[1] - start[1]);
          let a = Math.atan2(end[1] - start[1], end[0] - start[0]);
          if (Math.abs(a) > Math.PI / 2) a -= Math.sign(a) * Math.PI;
          labels.push([
            label,
            x,
            y,
            a,
            "road",
            type + 16 + Math.hypot(w * 0.5 - x, h * 0.5 - y) / 60,
          ]);
        }
      }
    }
    for (const pass of [0, 1]) {
      for (let j = 4; j >= 0; j--) {
        if (!roads[j].length) continue;
        const width = campus
          ? Math.max(2, Math.min(19, scale * [14, 12, 10, 8, 6][j]))
          : Math.max(
              1.1,
              Math.min(
                8,
                scale * [28, 23, 19, 13, 9][j] + [2.1, 1.9, 1.5, 0.85, 0.5][j],
              ),
            );
        c.lineWidth = pass ? width : width + (campus ? 1.1 : 0.8);
        c.strokeStyle = pass
          ? j <= 1
            ? palette.mainRoad
            : palette.street
          : campus
            ? palette.campusCasing
            : palette.cityCasing;
        c.beginPath();
        for (const line of roads[j]) strokePath(line);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
    if (moving) return;

    c.textAlign = "center";
    c.textBaseline = "middle";
    const placed = new Set();
    for (const [name, x, y, a, type] of labels.sort((m, n) => m[5] - n[5])) {
      if (placed.has(name) || placed.size > (small ? 7 : 16)) continue;
      const len = c.measureText(name).width * 0.5,
        dx = Math.abs(Math.cos(a) * len) + 10,
        dy = Math.abs(Math.sin(a) * len) + 10;
      if (x < dx + 3 || x > w - dx - 3 || y < dy + 4 || y > h - dy - 5)
        continue;
      if (
        blocked.some(
          ([l, t, r, b]) =>
            l < x + dx + 5 &&
            t < y + dy + 6 &&
            r > x - dx - 5 &&
            b > y - dy - 6,
        )
      )
        continue;
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.strokeStyle = palette.labelHalo;
      c.lineWidth = 3;
      c.strokeText(name, 0, 0);
      c.fillStyle = palette.label[type] || palette.label.park;
      c.fillText(name, 0, 0);
      c.restore();
      placed.add(name);
      blocked.push([x - dx - 28, y - dy - 18, x + dx + 28, y + dy + 18]);
    }
  }
}
