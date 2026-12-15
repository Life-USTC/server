import type { WorkspaceBusCopy } from "@/features/workspace/lib/bus-tab-types";
import { matchTableFilter, type TableFilterField } from "@/lib/table-filters";
import { sortApplicableRoutes } from "./bus-applicable-route-helpers";
import type {
  BusApplicableRoute,
  BusApplicableTrip,
} from "./bus-applicable-routes";

export function busStopFilterFields(
  campusId: number,
  name: string,
  copy: WorkspaceBusCopy,
): TableFilterField[] {
  return [
    {
      name: `stop${campusId}`,
      label: `${name} · ${copy.passThrough}`,
      options: [
        { value: "yes", label: copy.tableFilters.yes },
        { value: "no", label: copy.tableFilters.no },
      ],
    },
    {
      name: `time${campusId}`,
      label: `${name} · ${copy.arriveAt}`,
      type: "time",
    },
  ];
}

/** A station filter refers to the selected route segment, not an unrelated stop beyond the destination. */
export function filterBusTableRoutes(
  routes: BusApplicableRoute[],
  values: Record<string, string>,
  orderBy: "upcomingTrips" | "allTrips",
) {
  const stopFilters = Object.keys(values).filter(
    (key) => /^(stop|time)\d+$/.test(key) && values[key],
  );
  const selected = values.routeId?.trim()
    ? routes.filter((route) =>
        matchTableFilter(
          route.route.id,
          { name: "routeId", label: "", options: [] },
          values,
        ),
      )
    : routes;
  if (!stopFilters.length) return selected;

  const filtered = selected.flatMap((route) => {
    const segmentStops = route.route.stops.filter(
      (stop) =>
        stop.stopOrder >= route.startStop.stopOrder &&
        stop.stopOrder <= route.endStop.stopOrder,
    );
    const matches = (trip: BusApplicableTrip) =>
      stopFilters.every((key) => {
        const isTime = key.startsWith("time");
        const campusId = Number(key.slice(4));
        const stop = segmentStops.find((item) => item.campus.id === campusId);
        if (!isTime)
          return matchTableFilter(
            stop ? "yes" : "no",
            { name: key, label: "", options: [] },
            values,
          );
        const time = stop
          ? trip.stopTimes.find((item) => item.stopOrder === stop.stopOrder)
              ?.displayTime
          : null;
        return matchTableFilter(
          time,
          { name: key, label: "", type: "time" },
          values,
        );
      });
    const allTrips = route.allTrips.filter(matches);
    if (!allTrips.length) return [];
    const included = new Set(allTrips);
    const upcomingTrips = route.upcomingTrips.filter((trip) =>
      included.has(trip),
    );
    const visibleTrips = route.visibleTrips.filter((trip) =>
      included.has(trip),
    );
    return [
      {
        ...route,
        allTrips,
        upcomingTrips,
        visibleTrips,
        nextTrip: upcomingTrips[0] ?? null,
        totalTrips: allTrips.length,
      },
    ];
  });
  return sortApplicableRoutes(filtered, orderBy);
}
