import type { BusOperatingService } from "@/features/bus/lib/bus-calendar-types";
import type {
  BusApplicableRoute,
  BusComputedStopTime,
} from "@/features/bus/lib/bus-client";
import type { WorkspaceBusCopy } from "./bus-tab-types";

export function busServiceLabel(
  copy: WorkspaceBusCopy,
  service: BusOperatingService | undefined,
  day: BusOperatingService["dayType"],
) {
  if (service?.status === "unpublished") return "";
  if (service?.kind === "holiday" || service?.kind === "makeup")
    return copy.service[service.kind];
  return service?.season
    ? `${copy.service[service.season]} · ${copy.dayType[day]}`
    : copy.dayType[day];
}

export function busStopTimeLabel(stopTime: BusComputedStopTime) {
  if (!stopTime.displayTime) return "—";
  return stopTime.isEstimated
    ? `~${stopTime.displayTime}`
    : stopTime.displayTime;
}

// Keep the boarding-time order. A later appearance of the same line starts
// a new row group if another line departed in between.
export function groupBusDepartures<T extends { route: { id: number } }>(
  trips: T[],
) {
  const groups: { routeId: number; trips: T[] }[] = [];
  for (const trip of trips) {
    const last = groups.at(-1);
    if (last && last.routeId === trip.route.id) {
      last.trips.push(trip);
    } else {
      groups.push({
        routeId: trip.route.id,
        trips: [trip],
      });
    }
  }
  return groups;
}

export function nextBusTripHighlightKey(routes: BusApplicableRoute[]) {
  let bestKey: string | null = null;
  let bestMinutes = Number.POSITIVE_INFINITY;

  for (const route of routes) {
    for (const trip of route.visibleTrips) {
      if (trip.status !== "upcoming") continue;
      const minutes = trip.startTime.displayMinutes;
      if (minutes == null || minutes >= bestMinutes) continue;
      bestMinutes = minutes;
      bestKey = `${route.route.id}:${trip.trip.id}`;
    }
  }

  return bestKey;
}

export function hasEstimatedBusTimes(routes: BusApplicableRoute[]) {
  return routes.some((route) =>
    route.visibleTrips.some(
      ({ startTime, endTime }) => startTime.isEstimated || endTime.isEstimated,
    ),
  );
}
