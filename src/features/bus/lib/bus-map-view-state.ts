import {
  buildRoutePoints,
  computeMapViewBox,
  computeOffsets,
  layoutCampuses,
  layoutStations,
  pointsToPath,
} from "@/features/bus/components/bus-transit-map-layout";
import type {
  BusMapActiveTrip,
  BusMapData,
  BusMapDayTypeLabels,
} from "./bus-map-types";

export function buildBusMapViewState(
  mapData: BusMapData | null | undefined,
  dayTypeLabels: BusMapDayTypeLabels,
) {
  const positions = mapData ? layoutCampuses(mapData.campuses) : new Map();
  const allRouteIds = mapData
    ? mapData.routes.map((route) => route.routeId)
    : [];
  const offsets = mapData ? computeOffsets(mapData.routes) : new Map();
  const routePaths = mapData
    ? new Map(
        mapData.routes.map((route) => {
          const points = buildRoutePoints(route, positions, offsets);
          return [
            route.routeId,
            { points, path: pointsToPath(points) },
          ] as const;
        }),
      )
    : new Map();
  const stations = layoutStations(
    mapData?.campuses ?? [],
    positions,
    routePaths,
  );
  const viewBox = computeMapViewBox(stations);
  const activeRouteIds = new Set(
    mapData?.activeTrips.map((trip) => trip.routeId) ?? [],
  );
  const enRouteTrips =
    mapData?.activeTrips.filter((trip) => trip.status === "en-route") ?? [];
  const departingSoonTrips =
    mapData?.activeTrips.filter((trip) => trip.status === "departing-soon") ??
    [];

  return {
    activeRouteIds,
    allRouteIds,
    dayTypeLabel: mapData ? dayTypeLabels[mapData.todayType] : "",
    departingSoonCount: departingSoonTrips.length,
    departingSoonTrips,
    departingTripsByCampus: groupDepartingTripsByCampus(
      mapData,
      departingSoonTrips,
    ),
    enRouteCount: enRouteTrips.length,
    enRouteTrips,
    positions,
    routePaths,
    stations,
    totalTripsForToday: totalTripsForToday(mapData),
    viewBox,
  };
}

function totalTripsForToday(mapData: BusMapData | null | undefined) {
  return (
    mapData?.routes.reduce(
      (total, route) =>
        total +
        (mapData.todayType === "weekday"
          ? route.weekdayTrips
          : mapData.todayType === "saturday"
            ? route.saturdayTrips
            : route.sundayTrips),
      0,
    ) ?? 0
  );
}

function groupDepartingTripsByCampus(
  mapData: BusMapData | null | undefined,
  departingSoonTrips: BusMapActiveTrip[],
) {
  const grouped = new Map<number, BusMapActiveTrip[]>();
  if (!mapData) return grouped;
  for (const trip of departingSoonTrips) {
    const route = mapData.routes.find((item) => item.routeId === trip.routeId);
    const campusId = route?.stops[0]?.campusId;
    if (campusId == null) continue;
    const list = grouped.get(campusId) ?? [];
    list.push(trip);
    grouped.set(campusId, list);
  }
  return grouped;
}

export function focusBusJourney(
  network: BusMapData,
  { from, to }: { from: number; to: number },
) {
  const origin = network.campuses.find((c) => c.id === from);
  const destination = network.campuses.find((c) => c.id === to);
  if (!origin || !destination) return null;
  const routes = network.routes.filter(({ stops }) => {
    const start = stops.findIndex((s) => s.campusId === from);
    return (
      start >= 0 && stops.some((s, index) => index > start && s.campusId === to)
    );
  });
  if (!routes.length) return null;
  const ids = new Set(routes.map((r) => r.routeId));
  const stops = new Set(routes.flatMap((r) => r.stops.map((s) => s.campusId)));
  return {
    label: `${origin.namePrimary} → ${destination.namePrimary}`,
    data: {
      ...network,
      routes,
      campuses: network.campuses.filter((c) => stops.has(c.id)),
      activeTrips: network.activeTrips.filter((t) => ids.has(t.routeId)),
    },
  };
}
