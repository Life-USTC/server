import {
  getShanghaiElapsedMinutes,
  resolveApplicableRouteStops,
  sortApplicableRoutes,
  sortApplicableTrips,
} from "./bus-applicable-route-helpers";
import {
  type BusApplicableTrip,
  buildApplicableBusTrip,
} from "./bus-applicable-trip";
import type {
  BusRouteStopSummary,
  BusRouteSummary,
  BusTimetableData,
  BusTripSummary,
} from "./bus-types";

export type { BusApplicableTrip } from "./bus-applicable-trip";

export type BusApplicableRoute = {
  route: BusRouteSummary;
  startStop: BusRouteStopSummary;
  endStop: BusRouteStopSummary;
  visibleTrips: BusApplicableTrip[];
  upcomingTrips: BusApplicableTrip[];
  allTrips: BusApplicableTrip[];
  nextTrip: BusApplicableTrip | null;
  totalTrips: number;
};

function indexTripsByRoute(
  trips: BusTripSummary[],
  dayType: "weekday" | "saturday" | "sunday",
) {
  const tripsByRoute = new Map<number, BusTripSummary[]>();
  for (const trip of trips) {
    if (trip.dayType !== dayType) continue;
    const routeTrips = tripsByRoute.get(trip.routeId);
    if (routeTrips) {
      routeTrips.push(trip);
    } else {
      tripsByRoute.set(trip.routeId, [trip]);
    }
  }
  return tripsByRoute;
}

export function buildApplicableBusRoutes(input: {
  data: Pick<BusTimetableData, "routes" | "trips">;
  dayType: "weekday" | "saturday" | "sunday";
  originCampusId: number | null;
  destinationCampusId: number | null;
  showDepartedTrips: boolean;
  /** A recurring schedule can be read without a departure clock. */
  now: Date | null;
}): BusApplicableRoute[] {
  const {
    data,
    dayType,
    originCampusId,
    destinationCampusId,
    showDepartedTrips,
    now,
  } = input;
  const elapsedMinutes = now === null ? null : getShanghaiElapsedMinutes(now);
  const tripsByRoute = indexTripsByRoute(data.trips, dayType);

  return sortApplicableRoutes(
    data.routes.flatMap<BusApplicableRoute>((route) => {
      const stopSelection = resolveApplicableRouteStops({
        destinationCampusId,
        originCampusId,
        route,
      });
      if (!stopSelection) return [];
      const { endIndex, endStop, startIndex, startStop } = stopSelection;

      const allTrips = sortApplicableTrips(
        (tripsByRoute.get(route.id) ?? []).map<BusApplicableTrip>((trip) => {
          return buildApplicableBusTrip({
            endIndex,
            endStop,
            elapsedMinutes,
            route,
            startIndex,
            startStop,
            trip,
          });
        }),
      );

      const upcomingTrips = allTrips.filter(
        (trip) => trip.status === "upcoming",
      );

      return [
        {
          route,
          startStop,
          endStop,
          visibleTrips:
            now === null || showDepartedTrips
              ? allTrips
              : allTrips.filter((trip) => trip.status !== "departed"),
          upcomingTrips,
          allTrips,
          nextTrip: upcomingTrips[0] ?? null,
          totalTrips: allTrips.length,
        },
      ];
    }),
    now === null ? "allTrips" : "upcomingTrips",
  );
}
