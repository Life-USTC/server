import type {
  BusRouteSummary,
  BusTimetableData,
  BusUserPreferenceSummary,
} from "./bus-types";

type BusSelectionData = Pick<BusTimetableData, "campuses" | "routes">;

function hasRouteBetweenStops(
  route: BusRouteSummary,
  startCampusId: number | null,
  endCampusId: number | null,
) {
  if (
    startCampusId == null ||
    endCampusId == null ||
    startCampusId === endCampusId
  ) {
    return false;
  }

  const startStop = route.stops.find(
    (stop) => stop.campus.id === startCampusId,
  );
  const endStop = route.stops.find((stop) => stop.campus.id === endCampusId);

  return Boolean(
    startStop && endStop && startStop.stopOrder < endStop.stopOrder,
  );
}

export function getDefaultBusSelection(
  data: BusSelectionData,
  preference: BusUserPreferenceSummary | null,
): {
  startCampusId: number | null;
  endCampusId: number | null;
} {
  if (
    preference?.preferredOriginCampusId != null &&
    preference?.preferredDestinationCampusId != null &&
    data.routes.some((route) =>
      hasRouteBetweenStops(
        route,
        preference.preferredOriginCampusId,
        preference.preferredDestinationCampusId,
      ),
    )
  ) {
    return {
      startCampusId: preference.preferredOriginCampusId,
      endCampusId: preference.preferredDestinationCampusId,
    };
  }

  const firstUsableRoute = data.routes.find((route) => route.stops.length >= 2);
  if (firstUsableRoute) {
    return {
      startCampusId: firstUsableRoute.stops[0]?.campus.id ?? null,
      endCampusId:
        firstUsableRoute.stops[firstUsableRoute.stops.length - 1]?.campus.id ??
        null,
    };
  }

  return {
    startCampusId: data.campuses[0]?.id ?? null,
    endCampusId: data.campuses[1]?.id ?? null,
  };
}

export function busJourney(
  data: BusSelectionData,
  from?: number | null,
  to?: number | null,
) {
  if (from == null || to == null) return null;
  const start = data.campuses.find((c) => c.id === from);
  const end = data.campuses.find((c) => c.id === to);
  if (
    !start ||
    !end ||
    !data.routes.some((route) => hasRouteBetweenStops(route, from, to))
  )
    return null;
  return {
    startCampusId: from,
    endCampusId: to,
    label: `${start.namePrimary} → ${end.namePrimary}`,
  };
}

export function frequentJourneys(
  data: BusSelectionData,
  preference?: BusUserPreferenceSummary | null,
) {
  const gaoxin = data.campuses.find((c) => /^高新(区|校区)?$/.test(c.nameCn));
  const preferred = busJourney(
    data,
    preference?.preferredOriginCampusId,
    preference?.preferredDestinationCampusId,
  );
  const journeys = preferred ? [preferred] : [];
  for (const name of ["东区", "西区"]) {
    const origin = data.campuses.find((c) => c.nameCn === name);
    const pair = busJourney(data, origin?.id, gaoxin?.id);
    if (
      pair &&
      !(
        preferred?.startCampusId === pair.startCampusId &&
        preferred.endCampusId === pair.endCampusId
      )
    )
      journeys.push(pair);
  }
  return journeys;
}
