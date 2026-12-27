import {
  type Bounds,
  bounds,
  type Camera,
  intersects,
  type MultiPolygon,
  type Polygon,
} from "@life-ustc/campus-map";
import type { Viewer, ViewerCampus } from "./map";

const nightStyle = {
  grass: "294636",
  paved: "35474c",
  pitch: "335845",
  court: "38584e",
  track: "78554a",
  water: "19374b",
  road: "4b6166",
  walk: "42565a",
  line: "739487",
  building: "46575f",
  home: "45545d",
  class: "336f71",
  sport: "405e77",
  library: "3f687d",
  culture: "5e536d",
  food: "795b3c",
  clinic: "754d55",
  service: "564f48",
  other: "424e59",
  landmark: "4b5b63",
};
const geometryRank = [
  "grass",
  "paved",
  "court",
  "water",
  "pitch",
  "track",
  "line",
];

export class PaperRenderer {
  private readonly paths = new WeakMap<
    object,
    { rect: Bounds; path?: Path2D }
  >();

  constructor(
    private readonly view: Pick<Viewer, "context" | "db" | "f" | "layers">,
  ) {}

  draw(s: ViewerCampus, c: CanvasRenderingContext2D, v: Camera) {
    const {
      context: { dark },
      db,
      f: selectedPlace,
      layers: { candidates },
    } = this.view;
    const style: Record<string, string> = dark ? nightStyle : db.style;
    // Include the outline of a selected polygon even at the edge of a tilted view.
    const halfWidth = (v.w / 2 + 12) / v.zoom,
      halfHeight = (v.h / 2 + 12) / (v.zoom * Math.cos(v.tilt));
    const frame: Bounds = [
      v.cx - halfWidth,
      v.cy - halfHeight,
      v.cx + halfWidth,
      v.cy + halfHeight,
    ];
    c.save();
    c.translate(v.w / 2, v.h / 2);
    c.scale(v.zoom, -v.zoom * Math.cos(v.tilt));
    c.translate(-v.cx, -v.cy);
    const pathOf = (
      key: object,
      lines: Polygon,
      closed: boolean,
      margin = 0,
    ) => {
      let entry = this.paths.get(key);
      if (!entry) {
        entry = { rect: bounds(lines[0]) };
        this.paths.set(key, entry);
      }
      if (!intersects(entry.rect, frame, margin)) return;
      if (!entry.path) {
        const path = new Path2D();
        for (const line of lines) {
          for (let j = 0; j < line.length; j++) {
            if (j) path.lineTo(...line[j]);
            else path.moveTo(...line[j]);
          }
          if (closed) path.closePath();
        }
        entry.path = path;
      }
      return entry.path;
    };
    const shape = (
      geom: MultiPolygon,
      fill: string,
      stroke: string | null,
      width: number,
    ) => {
      for (const poly of geom) {
        const path = pathOf(poly, poly, true);
        if (!path) continue;
        c.fillStyle = fill;
        c.fill(path, "evenodd");
        if (stroke) {
          c.lineWidth = width / v.zoom;
          c.strokeStyle = stroke;
          c.stroke(path);
        }
      }
    };
    shape(
      s.border,
      dark ? "#203237" : "#dfebe4",
      dark ? "#4c7978" : "#8bb4aa",
      1.15,
    );
    s.paperSurfaces ??= geometryRank.flatMap((typ) =>
      s.surfaces.filter((f) => f.type === typ),
    );
    for (const f of s.paperSurfaces) {
      const typ = f.type;
      const selected = selectedPlace?.id === f.id;
      shape(
        f.poly,
        selected ? (dark ? "#9c623c" : "#f9c38d") : "#" + style[typ],
        selected
          ? dark
            ? "#ffbd84"
            : "#cf6123"
          : typ === "pitch"
            ? dark
              ? "#769787"
              : "#edf8ef"
            : null,
        selected ? 2 : 0.9,
      );
    }
    if (s.roads.length || s.architecture?.walks?.length) {
      c.lineCap = "round";
      c.lineJoin = "round";
    }
    for (const r of s.roads) {
      const path = pathOf(r, [r.pts], false, r.w / 2);
      if (!path) continue;
      c.lineWidth = Math.max(r.w, 1 / v.zoom);
      c.strokeStyle = "#" + style[r.type];
      c.stroke(path);
    }
    s.paperWalks ??= (s.architecture?.walks || []).map((walk) => ({
      ...walk,
      points: walk.points.map(([x, y]) => [x + s.origin[0], y + s.origin[1]]),
    }));
    for (const walk of s.paperWalks) {
      const path = pathOf(walk, [walk.points], false, (walk.width + 1) / 2);
      if (!path) continue;
      c.lineWidth = walk.width + 1;
      c.strokeStyle = dark ? "#597676" : "#829994";
      c.stroke(path);
      c.lineWidth = walk.width;
      c.strokeStyle =
        selectedPlace?.id === walk.owner
          ? "#e89754"
          : walk.green
            ? dark
              ? "#3c5a49"
              : "#b4ce9d"
            : dark
              ? "#4b595d"
              : "#f1e9d8";
      c.stroke(path);
    }
    for (const f of s.features) {
      if (!f.poly || (f.kind === "candidate" && !candidates)) continue;
      const selected =
        (selectedPlace?.id === f.id && !selectedPlace.approximate) ||
        selectedPlace?.parent === f.id ||
        !!selectedPlace?.parts?.includes(f.id);
      if (f.kind === "candidate") c.setLineDash([4 / v.zoom, 3 / v.zoom]);
      shape(
        f.poly,
        selected
          ? dark
            ? "#a36036"
            : "#f7ac6b"
          : f.kind === "candidate"
            ? dark
              ? "#735e3b"
              : "#f3dfae"
            : f.kind === "walkway"
              ? dark
                ? "#46736e"
                : "#92bdb3"
              : "#" + style[f.cat],
        selected
          ? dark
            ? "#ffaf74"
            : "#c85f1e"
          : f.kind === "candidate"
            ? "#b68c4c"
            : dark
              ? "#719095"
              : "#8caaa3",
        selected ? 2 : 1,
      );
      if (f.kind === "candidate") c.setLineDash([]);
    }
    c.restore();
  }
}
