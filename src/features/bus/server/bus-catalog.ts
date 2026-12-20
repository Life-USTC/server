import type { AppLocale } from "@/i18n/config";
import { toRouteListing } from "../lib/bus-route-listing";
import { busTripsToSlots } from "../lib/bus-route-slots";
import type { BusRouteListing, BusRouteTimetable } from "../lib/bus-types";
import { getBusCampuses } from "./bus-campus-records";
import { getStaticBusTimetableData } from "./bus-timetable-data";

export async function listBusRoutes(locale: AppLocale, serviceDate?: string) {
  const data = await getStaticBusTimetableData({ locale, serviceDate });
  if (!data) return { routes: [], campuses: await getBusCampuses(locale) };
  const routes = data.routes
    .map((r) => toRouteListing(locale, r))
    .filter((r): r is BusRouteListing => r != null);
  return {
    routes,
    campuses: data.campuses,
    ...(data.service && { service: data.service }),
  };
}

export async function getBusRouteTimetable(input: {
  routeId: number;
  locale: AppLocale;
  now?: string;
  serviceDate?: string;
  versionKey?: string | null;
}): Promise<BusRouteTimetable | null> {
  const { locale } = input;
  const data = await getStaticBusTimetableData(input);
  if (!data) return null;
  const records = data.routes;
  const record = records.find((r) => r.id === input.routeId);
  if (!record) return null;
  const listing = toRouteListing(locale, record);
  if (!listing) return null;

  const routeTrips = data.trips.filter(
    (trip) => trip.routeId === input.routeId,
  );

  const weekdayTrips = routeTrips.filter((trip) => trip.dayType === "weekday");
  const saturdayTrips = routeTrips.filter(
    (trip) => trip.dayType === "saturday",
  );
  const sundayTrips = routeTrips.filter((trip) => trip.dayType === "sunday");

  const firstCampusId = record.stops[0]?.campus.id;
  const lastCampusId = record.stops[record.stops.length - 1]?.campus.id;
  const alternateRoutes = records
    .filter((r) => {
      if (r.id === input.routeId || r.stops.length < 2) return false;
      return (
        r.stops[0]?.campus.id === firstCampusId &&
        r.stops[r.stops.length - 1]?.campus.id === lastCampusId
      );
    })
    .map((r) => toRouteListing(locale, r))
    .filter((r): r is BusRouteListing => r != null);

  return {
    ...(data.service && { service: data.service }),
    route: listing,
    weekday: busTripsToSlots(weekdayTrips),
    saturday: busTripsToSlots(saturdayTrips),
    sunday: busTripsToSlots(sundayTrips),
    alternateRoutes,
  };
}
