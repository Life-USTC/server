import type {
  BusApplicableRoute,
  BusApplicableTrip,
  BusComputedStopTime,
} from "@/features/bus/lib/bus-client";

export function busStopTimeLabel(stopTime: BusComputedStopTime) {
  if (!stopTime.displayTime) return "—";
  return stopTime.isEstimated
    ? `~${stopTime.displayTime}`
    : stopTime.displayTime;
}

function busRouteSegmentStopRange(route: BusApplicableRoute) {
  const stops = route.route.stops;
  const startIndex = stops.findIndex(
    (stop) => stop.stopOrder === route.startStop.stopOrder,
  );
  const endIndex = stops.findIndex(
    (stop) => stop.stopOrder === route.endStop.stopOrder,
  );

  return { endIndex, startIndex };
}

export function busRouteSegmentStopColumns(route: BusApplicableRoute) {
  const stops = route.route.stops;
  const { endIndex, startIndex } = busRouteSegmentStopRange(route);
  if (startIndex < 0 || endIndex < 0 || startIndex > endIndex) return [];

  return stops.slice(startIndex, endIndex + 1).map((stop) => ({
    label: stop.campus.namePrimary,
    stopOrder: stop.stopOrder,
  }));
}

export function busTripStopTimeForOrder(
  trip: BusApplicableTrip,
  stopOrder: number,
) {
  return (
    trip.stopTimes.find((stopTime) => stopTime.stopOrder === stopOrder) ??
    trip.startTime
  );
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
  return routes.some((route) => {
    const { stopOrder: start } = route.startStop;
    const { stopOrder: end } = route.endStop;
    return route.visibleTrips.some((trip) =>
      trip.stopTimes.some(
        ({ stopOrder, isEstimated }) =>
          isEstimated && stopOrder >= start && stopOrder <= end,
      ),
    );
  });
}
