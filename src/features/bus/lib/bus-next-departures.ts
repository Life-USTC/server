import { APP_TIME_ZONE } from "@/lib/time/parse-date-input";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { buildApplicableBusRoutes } from "./bus-applicable-routes";
import { resolveBusDayType } from "./bus-day-type";
import { dateBusDeparture } from "./bus-departure-date";
import {
  buildNoBusDepartureMessage,
  findNextAvailableBusDeparture,
} from "./bus-next-departure-guidance";
import type {
  BusNextDeparturesResult,
  BusResolvedDayType,
  BusTimetableData,
} from "./bus-types";
import { buildVisibleBusDepartures } from "./bus-visible-departures";

export function buildNextBusDeparturesFromData(
  data: BusTimetableData,
  input: {
    originCampusId: number;
    destinationCampusId: number;
    atTime?: string;
    dayType?: BusResolvedDayType;
    limit?: number;
    includeDeparted?: boolean;
    includeNextAvailableGuidance?: boolean;
  },
): BusNextDeparturesResult {
  const now = input.atTime ? shanghaiDayjs(input.atTime) : shanghaiDayjs();
  const dayType = resolveBusDayType(input.dayType, now);
  const originCampus =
    data.campuses.find((campus) => campus.id === input.originCampusId) ?? null;
  const destinationCampus =
    data.campuses.find((campus) => campus.id === input.destinationCampusId) ??
    null;

  const applicableRoutes = buildApplicableBusRoutes({
    data,
    dayType,
    originCampusId: input.originCampusId,
    destinationCampusId: input.destinationCampusId,
    showDepartedTrips: input.includeDeparted ?? false,
    now: now.toDate(),
  });

  const serviceDate = now.format("YYYY-MM-DD");
  const departures = buildVisibleBusDepartures({
    applicableRoutes,
    destinationCampus,
    limit: input.limit ?? 5,
    originCampus,
  }).map((trip) => dateBusDeparture(trip, serviceDate));
  const upcomingCount = departures.filter(
    (trip) => trip.status === "upcoming",
  ).length;

  const nextService =
    input.includeNextAvailableGuidance !== false &&
    upcomingCount === 0 &&
    applicableRoutes.length > 0
      ? findNextAvailableBusDeparture({
          data,
          destinationCampus,
          destinationCampusId: input.destinationCampusId,
          now,
          originCampus,
          originCampusId: input.originCampusId,
        })
      : null;
  const nextAvailableDeparture = nextService
    ? dateBusDeparture(nextService.departure, nextService.serviceDate)
    : null;

  const message = buildNoBusDepartureMessage({
    applicableRouteCount: applicableRoutes.length,
    dayType,
    departureCount: upcomingCount,
    nextAvailableDeparture,
  });

  return {
    originCampus,
    destinationCampus,
    atTime: now.toISOString(),
    timeZone: APP_TIME_ZONE,
    dayType,
    totalRoutes: applicableRoutes.length,
    departures,
    nextAvailableDeparture,
    message,
  };
}

export function selectNextBusDeparture(result: BusNextDeparturesResult) {
  return (
    result.departures.find((trip) => trip.status === "upcoming") ??
    result.nextAvailableDeparture
  );
}
