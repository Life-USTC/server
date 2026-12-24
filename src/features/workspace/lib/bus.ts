import {
  type BusApplicableTrip,
  buildApplicableBusRoutes,
} from "@/features/bus/lib/bus-applicable-routes";
import type { BusComputedStopTime } from "@/features/bus/lib/bus-stop-time-computation";
import type { BusRouteSummary } from "@/features/bus/lib/bus-types";
import type { ShuttleThumbnails } from "@/features/campus-map/server/shuttle-thumbnails";
import type { WorkspaceBusData } from "./bus-tab-types";

export async function readCalendar(
  serviceDate: string,
  locale: string,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ serviceDate });
  const response = await fetch(`/api/catalog/bus/calendar?${query}`, {
    credentials: "omit",
    headers: { "accept-language": locale },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) throw new Error("Could not load the dated timetable");
  return (await response.json()) as WorkspaceBusData;
}

export function busStopTimeLabel(stopTime: BusComputedStopTime) {
  if (!stopTime.displayTime) return "—";
  return stopTime.isEstimated
    ? `~${stopTime.displayTime}`
    : stopTime.displayTime;
}

export function busRoutePath(route: BusRouteSummary) {
  return route.stops.map(({ campus }) => campus.namePrimary).join(" → ");
}

function tripMinutes(time?: BusComputedStopTime) {
  return time?.displayMinutes ?? Infinity;
}

export function compareBusTrips(
  left?: BusApplicableTrip,
  right?: BusApplicableTrip,
) {
  return (
    tripMinutes(left?.startTime) - tripMinutes(right?.startTime) ||
    tripMinutes(left?.endTime) - tripMinutes(right?.endTime) ||
    0
  );
}

export function findBusDeparture(trips: BusApplicableTrip[], live: boolean) {
  return trips.find((trip) =>
    live ? trip.status === "upcoming" : trip.startTime.displayMinutes != null,
  );
}

export function busTrips(
  schedule: WorkspaceBusData,
  routes: BusRouteSummary[],
  from: number,
  to: number | null,
  now: Date | null,
) {
  const dayType = schedule.service?.dayType ?? schedule.trips[0]?.dayType;
  if (!dayType) return [];
  return buildApplicableBusRoutes({
    data: { trips: schedule.trips, routes },
    dayType,
    originCampusId: from,
    destinationCampusId: to,
    showDepartedTrips: true,
    now,
  });
}

export function busBoardingPoint(
  thumbnails: ShuttleThumbnails,
  route: BusRouteSummary,
  origin: number,
  tableUrl?: string,
) {
  const from = route.stops.findIndex(({ campus }) => campus.id === origin);
  const previous = route.stops[from - 1]?.campus.id;
  const variants = thumbnails.stops[origin];
  return (
    thumbnails.directions[`${previous}-${origin}`] ??
    variants?.[tableUrl ?? ""] ??
    variants?.default ??
    null
  );
}

export function busBoardingName(
  thumbnails: ShuttleThumbnails,
  trip: BusApplicableTrip,
  translated: boolean,
) {
  const { id, namePrimary } = trip.startStop.campus;
  const point = busBoardingPoint(
    thumbnails,
    trip.route,
    id,
    trip.trip.serviceInfo?.sourceUrl,
  );
  return translated ? namePrimary : (point?.name ?? namePrimary);
}

const visibleTripLimit = 7;

export function busTripWindow(
  trips: BusApplicableTrip[],
  live: boolean,
  showEarlier: boolean,
  showLater: boolean,
  selectedTrip?: number | null,
) {
  if (!live) return { rows: trips, earlierCount: 0, laterCount: 0 };
  const earlier = trips.filter(({ status }) => status === "departed");
  const remaining = trips.filter(({ status }) => status !== "departed");
  return {
    rows: [
      ...(showEarlier
        ? earlier
        : earlier.filter(({ trip }) => trip.id === selectedTrip)),
      ...remaining.filter(
        ({ trip }, index) =>
          showLater || index < visibleTripLimit || trip.id === selectedTrip,
      ),
    ],
    earlierCount: earlier.length,
    laterCount: Math.max(0, remaining.length - visibleTripLimit),
  };
}
