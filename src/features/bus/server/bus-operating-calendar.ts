import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import type {
  BusCalendar,
  BusOperatingService,
  BusServiceTable,
} from "../lib/bus-calendar-types";
import { resolveBusDayType } from "../lib/bus-day-type";
import { busScheduleRows } from "../lib/bus-schedule-rows";
import type {
  BusLocale,
  BusStaticPayload,
  BusTimetableData,
  BusTripSummary,
} from "../lib/bus-types";
import { isBusVersionEffectiveOn } from "../lib/bus-version-date";

type CalendarIndex = {
  calendar: BusCalendar;
  tableByTrip: Record<number, string>;
  routesByTable: Record<string, number[]>;
};
export type BusRelease = Omit<BusTimetableData, "fetchedAt" | "preferences"> & {
  index?: CalendarIndex;
};

export function indexBusCalendar(
  payload: BusStaticPayload,
  trips: BusTripSummary[],
  locale: BusLocale,
): Pick<BusRelease, "trips" | "index"> {
  const calendar = payload.calendar;
  if (!calendar) return { trips };
  const rows = new Map<string, ReturnType<typeof busScheduleRows>[number]>();
  const routesByTable: Record<string, number[]> = {};
  for (const day of ["weekday", "saturday", "sunday"] as const) {
    for (const row of busScheduleRows(payload[`${day}_routes`])) {
      const table = row.schedule.table;
      if (!table) throw new Error("Missing shuttle table");
      rows.set(`${day}:${row.routeId}:${row.position}`, row);
      routesByTable[table] ??= [];
      const ids = routesByTable[table];
      if (!ids.includes(row.routeId)) ids.push(row.routeId);
    }
  }
  const tableByTrip: Record<number, string> = {};
  const annotated = trips.map((trip) => {
    const row = rows.get(`${trip.dayType}:${trip.routeId}:${trip.position}`);
    const key = row?.schedule.table;
    if (!row || !key || row.stopTimes[0] !== trip.departureTime)
      throw new Error("Inconsistent shuttle trip");
    tableByTrip[trip.id] = key;
    const table = calendar.tables[key];
    const clock = trip.departureTime ?? "";
    return {
      ...trip,
      position: row.index,
      serviceInfo: {
        title: table.title[locale],
        sourceUrl: table.url,
        extra: table.extra,
        added: row.schedule.added?.includes(clock) ?? false,
        boarding: table.boarding?.[locale] ?? null,
        via: row.schedule.via?.[clock]?.[locale] ?? null,
      },
      stopTimes: table.estimatedArrival
        ? trip.stopTimes.map((stop, i) =>
            i === trip.stopTimes.length - 1 && stop.time
              ? { ...stop, estimated: true }
              : stop,
          )
        : trip.stopTimes,
    };
  });
  return { trips: annotated, index: { calendar, tableByTrip, routesByTable } };
}

/** A dated read uses the civil day bucket even when a line follows another pattern. */
export function resolveBusService(
  release: BusRelease,
  date: string,
  options: { dated: boolean; pinned?: boolean },
): Omit<BusTimetableData, "fetchedAt" | "preferences"> {
  const { index, ...data } = release;
  const dayType = resolveBusDayType(undefined, shanghaiDayjs(date));
  const period = index?.calendar.windows.find(
    (w) => w.from <= date && date <= w.until,
  );
  const isEffective =
    data.version && isBusVersionEffectiveOn(data.version, date);
  const available = index
    ? Boolean(period && isEffective)
    : Boolean((options.pinned && !options.dated) || isEffective);
  const tables: BusServiceTable[] = [];
  const routeIds = new Set<number>();
  if (index && period && available) {
    for (const [key, rule] of Object.entries(period.services)) {
      const t = index.calendar.tables[key];
      if (!options.dated && t.extra) continue;
      const ids = index.routesByTable[key];
      for (const id of ids) routeIds.add(id);
      tables.push({
        title: t.title[data.locale],
        from: t.from,
        until: t.until,
        url: t.url,
        extra: t.extra,
        boarding: t.boarding?.[data.locale] ?? null,
        pattern: rule === "auto" ? dayType : rule,
        routeIds: ids,
      });
    }
  }
  const trips: BusTripSummary[] = [];
  if (available) {
    for (const trip of data.trips) {
      const key = index?.tableByTrip[trip.id];
      if (index && (!key || !period || !Object.hasOwn(period.services, key)))
        continue;
      if (!options.dated) {
        if (!trip.serviceInfo?.extra) trips.push(trip);
        continue;
      }
      const pattern = key && period ? period.services[key] : "auto";
      if (trip.dayType !== (pattern === "auto" ? dayType : pattern)) continue;
      trips.push(trip.dayType === dayType ? trip : { ...trip, dayType });
    }
  }
  const service: BusOperatingService = {
    date,
    dayType,
    status: !available
      ? "unpublished"
      : tables.length > 0 && tables.every((t) => t.pattern === "off")
        ? "suspended"
        : "scheduled",
    season: period?.season ?? null,
    kind: period?.kind ?? null,
    sourceUrl: period?.sourceUrl ?? null,
    tables,
  };
  return {
    ...data,
    routes: !available
      ? []
      : index
        ? data.routes.filter((route) => routeIds.has(route.id))
        : data.routes,
    trips,
    ...(options.dated || !available ? { service } : {}),
  };
}
