import type { BusMapActiveTrip } from "@/features/bus/lib/bus-types";
import { ROUTE_PALETTE } from "./bus-transit-map-constants";
import type { Pos } from "./bus-transit-map-types";

export function routeColor(routeId: number, allRouteIds: number[]): string {
  const index = allRouteIds.indexOf(routeId);
  return ROUTE_PALETTE[index >= 0 ? index % ROUTE_PALETTE.length : 0];
}

export function hhmmToMin(value: string | null): number | null {
  if (!value) return null;
  const [hours, minutes] = value.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

function lerp(first: Pos, second: Pos, progress: number): Pos {
  return {
    x: first.x + (second.x - first.x) * progress,
    y: first.y + (second.y - first.y) * progress,
  };
}

export function computeBusTransform(
  trip: BusMapActiveTrip,
  points: Pos[],
): { x: number; y: number; angle: number } | null {
  if (trip.fromStopOrder == null || trip.toStopOrder == null) return null;
  // Use the drawn vertices, including the blended track offsets at junctions.
  const start = points[trip.fromStopOrder];
  const end = points[trip.toStopOrder];
  if (!start || !end) return null;
  const progress = Math.max(0.15, Math.min(0.85, trip.segmentProgress ?? 0.5));
  const point = lerp(start, end, progress);
  return {
    x: point.x,
    y: point.y,
    angle: Math.atan2(end.y - start.y, end.x - start.x) * (180 / Math.PI),
  };
}
