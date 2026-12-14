import type { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { buildApplicableBusRoutes } from "./bus-applicable-routes";
import { resolveBusDayType } from "./bus-day-type";
import { dateBusDeparture } from "./bus-departure-date";
import type {
  BusCampusSummary,
  BusNextDeparturesResult,
  BusResolvedDayType,
  BusTimetableData,
} from "./bus-types";
import { buildVisibleBusDepartures } from "./bus-visible-departures";

export const BUS_LOOKAHEAD_DAYS = 7;

export function missingBusStopMessage(
  { campuses, locale }: BusTimetableData,
  requestedIds: number[],
) {
  const missing = [...new Set(requestedIds)].join(", ");
  const choices = campuses
    .map(({ id, namePrimary }) => `${id} ${namePrimary}`)
    .join(" · ");
  if (locale === "zh-cn") {
    return `本时刻表中没有校车站点编号 ${missing}。校车站点和教务校区分别编号。${choices ? `请按站名选择（${choices}）。` : ""}`;
  }
  return `Unrecognized shuttle stop ID (${missing}). Shuttle stops and academic campuses use separate IDs.${choices ? ` Choose a stop by name (${choices}).` : ""}`;
}

export function buildNoBusDepartureMessage({
  applicableRouteCount,
  dayType,
  departureCount,
  nextAvailableDeparture,
}: {
  applicableRouteCount: number;
  dayType: BusResolvedDayType;
  departureCount: number;
  nextAvailableDeparture: BusNextDeparturesResult["nextAvailableDeparture"];
}) {
  return departureCount > 0
    ? null
    : nextAvailableDeparture
      ? `No more ${dayType} departures are available right now. The next available service is on ${nextAvailableDeparture.serviceDate} at ${nextAvailableDeparture.departureTime ?? "an unknown time"}.`
      : applicableRouteCount === 0
        ? "No shuttle route is available for the requested origin and destination campuses."
        : `No more ${dayType} departures are available in the next ${BUS_LOOKAHEAD_DAYS} days for the requested route.`;
}

export function findNextAvailableBusDeparture({
  data,
  destinationCampus,
  destinationCampusId,
  now,
  originCampus,
  originCampusId,
}: {
  data: BusTimetableData;
  destinationCampus: BusCampusSummary | null;
  destinationCampusId: number;
  now: ReturnType<typeof shanghaiDayjs>;
  originCampus: BusCampusSummary | null;
  originCampusId: number;
}) {
  for (let dayOffset = 1; dayOffset <= BUS_LOOKAHEAD_DAYS; dayOffset += 1) {
    const serviceStart = now.add(dayOffset, "day").startOf("day");
    const applicableRoutes = buildApplicableBusRoutes({
      data,
      destinationCampusId,
      originCampusId,
      dayType: resolveBusDayType(undefined, serviceStart),
      now: serviceStart.toDate(),
      showDepartedTrips: false,
    });
    const [trip] = buildVisibleBusDepartures({
      applicableRoutes,
      destinationCampus,
      limit: 1,
      originCampus,
    });
    if (!trip) continue;
    const departure = dateBusDeparture(trip, serviceStart.format("YYYY-MM-DD"));
    if (departure.departureAtMs !== null) {
      return {
        ...departure,
        minutesUntilDeparture: Math.ceil(
          (departure.departureAtMs - now.valueOf()) / 60_000,
        ),
      };
    }
  }
  return null;
}
