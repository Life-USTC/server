import {
  buildNextBusDeparturesFromData,
  type getBusTimetableData,
} from "@/features/bus/server/bus-service";

type BusTimetableResult = NonNullable<
  Awaited<ReturnType<typeof getBusTimetableData>>
>;

export function shuttleStopHint(
  locale: BusTimetableResult["locale"],
  versionKey?: string,
) {
  if (locale === "zh-cn") {
    return versionKey
      ? "请用相同的 versionKey 调用 catalog_bus_timetable_get，按站名查找该版时刻表的校车站点编号。"
      : "请调用 catalog_bus_route_list，按站名查找校车站点编号。教务校区编号不能代替校车站点编号。";
  }
  return versionKey
    ? "Use catalog_bus_timetable_get with the same versionKey to find shuttle stops by name in that timetable."
    : "Use catalog_bus_route_list to find shuttle stops by name. Academic campus IDs are separate.";
}

export function summarizeBusTimetable(result: BusTimetableResult) {
  const weekdayTrips = result.trips.filter(
    (trip) => trip.dayType === "weekday",
  );
  const saturdayTrips = result.trips.filter(
    (trip) => trip.dayType === "saturday",
  );
  const sundayTrips = result.trips.filter((trip) => trip.dayType === "sunday");
  const nextDepartures =
    result.preferences?.preferredOriginCampusId != null &&
    result.preferences?.preferredDestinationCampusId != null
      ? buildNextBusDeparturesFromData(result, {
          originCampusId: result.preferences.preferredOriginCampusId,
          destinationCampusId: result.preferences.preferredDestinationCampusId,
          atTime: result.service?.date ?? result.fetchedAt,
          includeNextAvailableGuidance: false,
          includeDeparted: result.preferences.showDepartedTrips,
          limit: 3,
        }).departures
      : [];
  const nextDeparturesMessage =
    result.preferences?.preferredOriginCampusId == null ||
    result.preferences?.preferredDestinationCampusId == null
      ? "Save preferred origin and destination campuses or call catalog_bus_departure_next for a specific route query."
      : nextDepartures.length === 0
        ? "No immediate departures are available for the saved campus preference."
        : null;

  return {
    ...(result.service && { service: result.service }),
    locale: result.locale,
    fetchedAt: result.fetchedAt,
    version: result.version
      ? {
          key: result.version.key,
          title: result.version.title,
          effectiveFrom: result.version.effectiveFrom,
          effectiveUntil: result.version.effectiveUntil,
        }
      : null,
    counts: {
      campuses: result.campuses.length,
      routes: result.routes.length,
      weekdayTrips: weekdayTrips.length,
      saturdayTrips: saturdayTrips.length,
      sundayTrips: sundayTrips.length,
    },
    campuses: result.campuses.map((campus) => ({
      id: campus.id,
      namePrimary: campus.namePrimary,
      nameSecondary: campus.nameSecondary,
    })),
    routes: result.routes.map((route) => ({
      id: route.id,
      nameCn: route.nameCn,
      nameEn: route.nameEn,
      descriptionPrimary: route.descriptionPrimary,
      descriptionSecondary: route.descriptionSecondary,
    })),
    preferences: result.preferences,
    nextDepartures,
    nextDeparturesMessage,
    notice: result.notice?.message ? { message: result.notice.message } : null,
  };
}

export function buildFullBusTimetable(result: BusTimetableResult) {
  const canonical = summarizeBusTimetable(result);
  return {
    ...result,
    counts: canonical.counts,
    nextDepartures: canonical.nextDepartures,
    nextDeparturesMessage: canonical.nextDeparturesMessage,
  };
}
