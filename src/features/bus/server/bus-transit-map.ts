import type { AppLocale } from "@/i18n/config";
import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { withPublicDataDependencies } from "@/lib/cache/public-data-freshness";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { resolveBusDayType } from "../lib/bus-departures";
import { buildBusMapActiveTrips } from "../lib/bus-map-active-trips";
import {
  buildBusRouteEdges,
  buildBusRouteTripCounts,
} from "../lib/bus-map-route-edges";
import type { BusMapCampusNode, BusMapData } from "../lib/bus-types";
import { getStaticBusTimetableData } from "./bus-timetable-data";

export async function getBusMapData(input: {
  locale: AppLocale;
  now?: string;
  versionKey?: string | null;
}): Promise<BusMapData | null> {
  const locale = input.locale;
  const now = input.now ? shanghaiDayjs(input.now) : shanghaiDayjs();
  const todayType = resolveBusDayType(undefined, now);
  const { value: timetable, deadline } = await withPublicDataDependencies(() =>
    getStaticBusTimetableData({
      locale,
      now: now.toISOString(),
      serviceDate: now.format("YYYY-MM-DD"),
      versionKey: input.versionKey,
    }),
  );
  if (!timetable) return null;

  const tripCounts = buildBusRouteTripCounts(timetable.trips);

  if (!tripCounts.size) return null;
  const records = timetable.routes.filter((route) => tripCounts.has(route.id));
  const stops = new Set(
    records.flatMap((route) => route.stops.map((s) => s.campus.id)),
  );
  const campusNodes: BusMapCampusNode[] = timetable.campuses
    .filter((c) => stops.has(c.id))
    .map((c) => ({
      id: c.id,
      namePrimary: c.namePrimary,
      nameSecondary: c.nameSecondary,
      latitude: c.latitude,
      longitude: c.longitude,
    }));

  const routeEdges = buildBusRouteEdges({
    locale,
    records,
    tripCounts,
  });

  const nowMinutes = now.hour() * 60 + now.minute();
  const { activeTrips, minutesUntilChange } = buildBusMapActiveTrips({
    nowMinutes,
    todayType,
    trips: timetable.trips.map((trip) => ({
      ...trip,
      stopTimes: trip.stopTimes.map((stop) => stop.time),
    })),
  });

  const untilChangeMs =
    minutesUntilChange * 60_000 - now.second() * 1000 - now.millisecond();
  return {
    refreshAfterMs: Math.min(
      untilChangeMs,
      // A warm release may have only seconds left in its five-minute lifetime.
      deadline === undefined
        ? CACHE_POLICIES.busCalendar.freshSeconds * 1000
        : Math.max(1000, deadline - Date.now()),
    ),
    campuses: campusNodes,
    routes: routeEdges,
    activeTrips,
    todayType,
    now: now.toISOString(),
  };
}
