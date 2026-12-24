import { buildApplicableBusRoutes } from "@/features/bus/lib/bus-applicable-routes";
import { resolveClientBusDayType } from "@/features/bus/lib/bus-client-time";
import { dateBusDeparture } from "@/features/bus/lib/bus-departure-date";
import { BUS_LOOKAHEAD_DAYS } from "@/features/bus/lib/bus-next-departure-guidance";
import { buildVisibleBusDepartures } from "@/features/bus/lib/bus-visible-departures";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import type { WorkspaceBusData } from "./bus-tab-types";

export async function readCalendar(
  { serviceDate }: { serviceDate: string },
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ serviceDate });
  const response = await fetch(`/api/catalog/bus/calendar?${query}`, {
    credentials: "omit",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) throw new Error("Could not load the dated timetable");
  return (await response.json()) as WorkspaceBusData;
}

export async function readOriginDepartures(
  todayBus: WorkspaceBusData,
  originCampusId: number,
  atTime: Date,
  signal: AbortSignal,
) {
  const now = shanghaiDayjs(atTime);
  for (let offset = 0; offset <= BUS_LOOKAHEAD_DAYS; offset++) {
    const day = offset === 0 ? now : now.add(offset, "day").startOf("day");
    const serviceDate = day.format("YYYY-MM-DD");
    const data =
      offset === 0 ? todayBus : await readCalendar({ serviceDate }, signal);
    if (data.service && data.service.status !== "scheduled") continue;
    const applicableRoutes = buildApplicableBusRoutes({
      data,
      dayType: data.service?.dayType ?? resolveClientBusDayType(day.toDate()),
      originCampusId,
      destinationCampusId: null,
      showDepartedTrips: false,
      now: day.toDate(),
    });
    const departures = buildVisibleBusDepartures({
      applicableRoutes,
      originCampus:
        data.campuses.find((stop) => stop.id === originCampusId) ?? null,
      destinationCampus: null,
      limit: 3,
    }).map((trip) => {
      const departure = dateBusDeparture(trip, serviceDate);
      const route = applicableRoutes.find(
        (item) => item.route.id === trip.routeId,
      );
      return {
        ...departure,
        destinationCampus: route?.endStop.campus ?? null,
        minutesUntilDeparture:
          departure.departureAtMs === null
            ? null
            : Math.ceil((departure.departureAtMs - atTime.getTime()) / 60_000),
      };
    });
    if (departures.length) {
      return {
        service: todayBus.service,
        nextService: data.service,
        departures,
        nextDeparture: departures[0],
      };
    }
  }
  return { service: todayBus.service, departures: [], nextDeparture: null };
}
