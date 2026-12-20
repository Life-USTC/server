import type {
  BusMapCampusNode,
  BusMapRoutePath,
} from "@/features/bus/lib/bus-map-types";
import { CAMPUS_LABEL_FONT_PX, NODE_R } from "./bus-transit-map-constants";
import type { Pos } from "./bus-transit-map-types";

type Bounds = { left: number; top: number; right: number; bottom: number };
type Anchor = "start" | "middle" | "end";
type Label = Pos & { textAnchor: Anchor; bounds: Bounds };

export type MapStation = {
  campus: BusMapCampusNode;
  position: Pos;
  label: Label;
};

function overlaps(a: Bounds, b: Bounds) {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

// Clip the segment to the label's horizontal span before comparing heights.
function crosses({ left, right, top, bottom }: Bounds, a: Pos, b: Pos) {
  const start = Math.max(left, Math.min(a.x, b.x));
  const end = Math.min(right, Math.max(a.x, b.x));
  if (start > end) return false;
  const yAt = (x: number) => a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x);
  const y1 = a.x === b.x ? a.y : yAt(start);
  const y2 = a.x === b.x ? b.y : yAt(end);
  return Math.min(y1, y2) < bottom && Math.max(y1, y2) > top;
}

function labelOptions(p: Pos, campus: BusMapCampusNode): Label[] {
  // Reserve the larger mobile font and its halo on both screen sizes.
  const font = CAMPUS_LABEL_FONT_PX;
  const width = Math.max(
    campus.namePrimary.length * font,
    (campus.nameSecondary?.length ?? 0) * 16,
  );
  const gap = NODE_R + 16;
  const above = -gap - font / 3;
  const below = gap + font;
  const padding = 7; // Label halo and half the highlighted track width.
  function option(dx: number, dy: number, textAnchor: Anchor): Label {
    const x = p.x + dx;
    const y = p.y + dy;
    const left =
      x -
      (textAnchor === "middle" ? width / 2 : textAnchor === "end" ? width : 0);
    const bounds = {
      left: left - padding,
      right: left + width + padding,
      top: y - font - padding,
      bottom: y + (campus.nameSecondary ? 28 : font / 3) + padding,
    };
    return { x, y, textAnchor, bounds };
  }

  return [
    option(0, above, "middle"),
    option(width / 4, above, "middle"),
    option(gap, font / 3, "start"),
    option(-gap, font / 3, "end"),
    option(0, below, "middle"),
    option(-NODE_R, below, "middle"),
    option(-NODE_R, below, "end"),
    option(-gap, above, "middle"),
    option(NODE_R, below, "start"),
    option(-gap - NODE_R, above, "end"),
    option(gap + NODE_R, above, "start"),
  ];
}

export function layoutStations(
  campuses: BusMapCampusNode[],
  positions: Map<number, Pos>,
  routes: Map<number, BusMapRoutePath>,
) {
  const radius = NODE_R + 6;
  const occupied = [...positions.values()].map(({ x, y }) => ({
    left: x - radius,
    right: x + radius,
    top: y - radius,
    bottom: y + radius,
  }));
  const segments = [...routes.values()].flatMap(({ points }) =>
    points.slice(1).map((end, i) => ({ start: points[i], end })),
  );
  const stations: MapStation[] = [];
  for (const campus of campuses) {
    const position = positions.get(campus.id);
    if (!position) continue;
    const options = labelOptions(position, campus);
    const available = options.filter(
      ({ bounds }) => !occupied.some((other) => overlaps(other, bounds)),
    );
    // If every open spot crosses a route, keep the station markers clear.
    const label =
      available.find(
        ({ bounds }) =>
          !segments.some(({ start, end }) => crosses(bounds, start, end)),
      ) ??
      available[0] ??
      options[0];
    occupied.push(label.bounds);
    stations.push({ campus, position, label });
  }
  return stations;
}
