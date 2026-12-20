import { normalizeBusCampusCoordinates } from "@/features/bus/lib/bus-route-data";
import type { BusMapCampusNode } from "@/features/bus/lib/bus-types";
import {
  CAMPUS_LABEL_FONT_PX,
  MIN_VIEW_BOX_ASPECT,
  PAD,
  SVG_H,
  SVG_W,
  VIEW_BOX_EDGE,
} from "./bus-transit-map-constants";
import type { MapStation } from "./bus-transit-map-labels";
import type { MapViewBox, Pos } from "./bus-transit-map-types";

export type { MapViewBox, Pos } from "./bus-transit-map-types";

type Station = Pos & { id: number };

/**
 * Stretch crowded intervals on each axis without changing their order. Every
 * station inside an interval shares the stretch, even if it is on another
 * route. A nearly horizontal or vertical pair only needs space along its
 * main axis, so small differences in latitude or longitude stay small.
 */
function spaceAxis(
  points: Station[],
  axis: "x" | "y",
  gap: number,
  size: number,
) {
  const other = axis === "x" ? "y" : "x";
  const ordered = [...points].sort(
    (a, b) => a[axis] - b[axis] || a[other] - b[other] || a.id - b.id,
  );
  const stretch = ordered.map(() => 1);
  for (const [i, start] of ordered.entries()) {
    // Scan back toward the start. Every interval up to a crowded pair's
    // endpoint needs at least that pair's stretch, even across another stop.
    let factor = 1;
    for (let j = ordered.length - 1; j > i; j--) {
      const end = ordered[j];
      const span = end[axis] - start[axis];
      if (span > 0 && 2 * span >= Math.abs(end[other] - start[other])) {
        factor = Math.max(factor, gap / span);
      }
      stretch[j] = Math.max(stretch[j], factor);
    }
  }

  const offsets = new Map<number, number>();
  let length = 0;
  for (const [i, point] of ordered.entries()) {
    const previous = ordered[i - 1];
    if (previous) {
      // Co-located boarding points have no natural direction. Stack them by id.
      const samePlace = point.x === previous.x && point.y === previous.y;
      length +=
        samePlace && axis === "y"
          ? gap
          : (point[axis] - previous[axis]) * stretch[i];
    }
    offsets.set(point.id, length);
  }
  const scale = length ? Math.min(1, (size - 2 * PAD) / length) : 1;
  return (id: number) =>
    size / 2 + ((offsets.get(id) ?? 0) - length / 2) * scale;
}

export function layoutCampuses(campuses: BusMapCampusNode[]): Map<number, Pos> {
  if (!campuses.length) return new Map();

  const stops = campuses.map((campus) => ({
    id: campus.id,
    ...normalizeBusCampusCoordinates(campus),
  }));
  const latitudes = stops.map((s) => s.latitude);
  const longitudes = stops.map((s) => s.longitude);
  const north = Math.max(...latitudes);
  const south = Math.min(...latitudes);
  const west = Math.min(...longitudes);
  // At city scale, longitude spans shrink by cos(latitude). SVG y grows south.
  const longitudeScale = Math.cos(((north + south) / 2) * (Math.PI / 180));
  const width = (Math.max(...longitudes) - west) * longitudeScale;
  const height = north - south;
  const scale =
    1 / (Math.max(width / (SVG_W - 2 * PAD), height / (SVG_H - 2 * PAD)) || 1);
  const points = stops.map(({ id, latitude, longitude }) => ({
    id,
    x: (longitude - west) * longitudeScale * scale,
    y: (north - latitude) * scale,
  }));

  const x = spaceAxis(points, "x", 4 * CAMPUS_LABEL_FONT_PX, SVG_W);
  const y = spaceAxis(points, "y", 3 * CAMPUS_LABEL_FONT_PX, SVG_H);
  return new Map(points.map(({ id }) => [id, { x: x(id), y: y(id) }]));
}

/** Crop the SVG to the graph so the network fills the rendered width. */
export function computeMapViewBox(stations: MapStation[]): MapViewBox {
  if (!stations.length) {
    return { height: SVG_H, minX: 0, minY: 0, width: SVG_W };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const { position, label } of stations) {
    minX = Math.min(minX, position.x - VIEW_BOX_EDGE, label.bounds.left);
    maxX = Math.max(maxX, position.x + VIEW_BOX_EDGE, label.bounds.right);
    minY = Math.min(minY, position.y - VIEW_BOX_EDGE, label.bounds.top);
    maxY = Math.max(maxY, position.y + VIEW_BOX_EDGE, label.bounds.bottom);
  }

  let width = Math.max(maxX - minX, 1);
  const height = Math.max(maxY - minY, 1);

  // Portrait crops become enormous when stretched to full content width.
  if (width / height < MIN_VIEW_BOX_ASPECT) {
    const targetWidth = height * MIN_VIEW_BOX_ASPECT;
    const pad = (targetWidth - width) / 2;
    minX -= pad;
    width = targetWidth;
  }

  return {
    height,
    minX,
    minY,
    width,
  };
}
