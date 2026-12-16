import type {
  BusApplicableRoute,
  BusComputedStopTime,
} from "@/features/bus/lib/bus-client";

export function busStopTimeLabel(stopTime: BusComputedStopTime) {
  if (!stopTime.displayTime) return "—";
  return stopTime.isEstimated
    ? `~${stopTime.displayTime}`
    : stopTime.displayTime;
}

// All journeys share the first two columns. Only add stops between the
// selected endpoints, in a stable order as the next departure changes.
export function busTimetableColumns(routes: BusApplicableRoute[]) {
  const first = routes[0];
  if (!first) return [];
  const intermediate = new Map<number, string>();
  for (const { route, startStop, endStop, visibleTrips } of routes) {
    if (!visibleTrips.length) continue;
    for (const { stopOrder, campus } of route.stops) {
      if (
        stopOrder > startStop.stopOrder &&
        stopOrder < endStop.stopOrder &&
        campus.id !== startStop.campus.id &&
        campus.id !== endStop.campus.id
      )
        intermediate.set(campus.id, campus.namePrimary);
    }
  }
  return [
    first.startStop.campus,
    first.endStop.campus,
    ...Array.from(intermediate, ([id, namePrimary]) => ({
      id,
      namePrimary,
    })).sort((a, b) => a.id - b.id),
  ];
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
