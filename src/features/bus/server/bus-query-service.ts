import type { AppLocale } from "@/i18n/config";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { buildNextBusDeparturesFromData } from "../lib/bus-departures";
import {
  BUS_LOOKAHEAD_DAYS,
  buildNoBusDepartureMessage,
  missingBusStopMessage,
} from "../lib/bus-next-departure-guidance";
import { selectNextBusDeparture } from "../lib/bus-next-departures";
import { searchBusRoutesFromData } from "../lib/bus-route-search";
import type {
  BusCampusSummary,
  BusNextDeparture,
  BusNextDeparturesResult,
  BusResolvedDayType,
  BusTimetableData,
} from "../lib/bus-types";
import { isBusVersionEffectiveOn } from "../lib/bus-version-date";
import { type BusRelease, resolveBusService } from "./bus-operating-calendar";
import {
  getBusRelease,
  getBusTimetableData,
  getStaticBusTimetableData,
} from "./bus-timetable-data";

function datedRead(
  release: BusRelease,
  now: ReturnType<typeof shanghaiDayjs>,
  dated: boolean,
  pinned: boolean,
): BusTimetableData {
  return {
    ...resolveBusService(release, now.format("YYYY-MM-DD"), { dated, pinned }),
    fetchedAt: now.toISOString(),
    preferences: null,
  };
}

export async function getNextBusDepartures(input: {
  locale: AppLocale;
  originCampusId: number;
  destinationCampusId: number;
  atTime?: string;
  dayType?: BusResolvedDayType;
  limit?: number;
  includeDeparted?: boolean;
  versionKey?: string | null;
}): Promise<BusNextDeparturesResult | null> {
  const now = input.atTime ? shanghaiDayjs(input.atTime) : shanghaiDayjs();
  const release = await getBusRelease({ ...input, now: now.toISOString() });
  if (!release) return null;
  const dated = !input.dayType || input.dayType === "auto";
  const pinned = Boolean(input.versionKey);
  const data = datedRead(release, now, dated, pinned);
  const result = buildNextBusDeparturesFromData(data, {
    ...input,
    atTime: now.toISOString(),
    includeNextAvailableGuidance: false,
  });
  if (data.service?.status === "unpublished") {
    result.message =
      data.locale === "zh-cn"
        ? "该日期的班车安排尚未公布。"
        : "Shuttle service has not been published for this date.";
  }
  if (selectNextBusDeparture(result)) return result;
  // A subsequent timetable can introduce a stop that is absent today.
  if (!result.originCampus || !result.destinationCampus) {
    const missing = [];
    if (!result.originCampus) missing.push(input.originCampusId);
    if (!result.destinationCampus) missing.push(input.destinationCampusId);
    result.message = missingBusStopMessage(data, missing);
  }
  // Cache the immutable release, never a day's projection. New periods and
  // special services can start at midnight inside the same release.
  const releases = new Map<string, BusRelease | null>();
  if (release.version) releases.set(release.version.key, release);
  for (let offset = 1; offset <= BUS_LOOKAHEAD_DAYS; offset += 1) {
    const day = now.add(offset, "day").startOf("day");
    const serviceDate = day.format("YYYY-MM-DD");
    const version = pinned
      ? release.version
      : data.availableVersions.find((candidate) =>
          isBusVersionEffectiveOn(candidate, serviceDate),
        );
    if (!version || !isBusVersionEffectiveOn(version, serviceDate)) continue;
    if (!releases.has(version.key)) {
      releases.set(
        version.key,
        await getBusRelease({
          locale: input.locale,
          now: day.toISOString(),
          versionKey: version.key,
        }),
      );
    }
    const future = releases.get(version.key);
    if (!future) continue;
    const timetable = datedRead(future, day, true, pinned);
    if (timetable.service?.status === "unpublished") continue;
    const nextDay = buildNextBusDeparturesFromData(timetable, {
      originCampusId: input.originCampusId,
      destinationCampusId: input.destinationCampusId,
      atTime: day.toISOString(),
      limit: 1,
      includeNextAvailableGuidance: false,
    });
    const trip = nextDay.departures[0];
    if (trip?.departureAtMs != null) {
      result.nextService = timetable.service;
      result.nextAvailableDeparture = {
        ...trip,
        minutesUntilDeparture: Math.ceil(
          (trip.departureAtMs - now.valueOf()) / 60_000,
        ),
      };
      result.message = buildNoBusDepartureMessage({
        applicableRouteCount: result.totalRoutes,
        dayType: result.dayType,
        departureCount: 0,
        nextAvailableDeparture: result.nextAvailableDeparture,
      });
      break;
    }
  }

  return result;
}

export async function searchBusRoutes(input: {
  locale: AppLocale;
  originCampusId?: number;
  destinationCampusId?: number;
  serviceDate?: string;
  versionKey?: string | null;
}) {
  const data = await getBusTimetableData({
    locale: input.locale,
    serviceDate: input.serviceDate,
    versionKey: input.versionKey,
  });
  if (!data) return null;

  return searchBusRoutesFromData(data, input);
}

function nextDeparturesFromCampus(
  timetable: BusTimetableData,
  originCampusId: number,
  atTime: string,
  limit: number,
): BusNextDeparture[] {
  return timetable.campuses
    .map((campus) => campus.id)
    .filter((id) => id !== originCampusId)
    .flatMap((destinationCampusId) =>
      buildNextBusDeparturesFromData(timetable, {
        atTime,
        destinationCampusId,
        includeNextAvailableGuidance: false,
        limit: 1,
        originCampusId,
      }).departures.slice(0, 1),
    )
    .sort(
      (left, right) =>
        (left.minutesUntilDeparture ?? Number.MAX_SAFE_INTEGER) -
        (right.minutesUntilDeparture ?? Number.MAX_SAFE_INTEGER),
    )
    .slice(0, limit);
}

/**
 * The campus served by the most routes, i.e. the one whose departure board is
 * useful to the widest audience. Derived from the imported topology rather than
 * hardcoded so a future network change moves the hub on its own; ties resolve
 * to the lowest campus id for a stable answer.
 */
function resolveHubCampus(timetable: BusTimetableData) {
  const routeCounts = new Map<number, number>();
  for (const route of timetable.routes) {
    for (const campusId of new Set(route.stops.map((stop) => stop.campus.id))) {
      routeCounts.set(campusId, (routeCounts.get(campusId) ?? 0) + 1);
    }
  }
  return (
    [...timetable.campuses]
      .sort(
        (left, right) =>
          (routeCounts.get(right.id) ?? 0) - (routeCounts.get(left.id) ?? 0) ||
          left.id - right.id,
      )
      .at(0) ?? null
  );
}

/**
 * Departure board for a visitor with no campus preference: the busiest campus
 * and the soonest trip from it to each place it connects to. One timetable read
 * serves both halves.
 */
export async function getNextDeparturesFromHubCampus(input: {
  locale: AppLocale;
  atTime?: string;
  limit?: number;
}): Promise<{
  originCampus: BusCampusSummary;
  departures: BusNextDeparture[];
} | null> {
  const now = input.atTime ? shanghaiDayjs(input.atTime) : shanghaiDayjs();
  const data = await getStaticBusTimetableData({
    locale: input.locale,
    serviceDate: now.format("YYYY-MM-DD"),
    now: now.toISOString(),
  });
  if (!data) return null;

  const timetable: BusTimetableData = { ...data, preferences: null };
  const originCampus = resolveHubCampus(timetable);
  if (!originCampus) return null;

  return {
    departures: nextDeparturesFromCampus(
      timetable,
      originCampus.id,
      now.toISOString(),
      input.limit ?? 3,
    ),
    originCampus,
  };
}
