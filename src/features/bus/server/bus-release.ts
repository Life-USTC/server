import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { sha256Hex } from "@/lib/crypto/web-crypto";
import { prisma } from "@/lib/db/prisma";
import { getOptionalTrimmedEnv } from "@/lib/ports/env";
import { getCanonicalOrigin } from "@/lib/site-url";
import { buildRouteSummary } from "../lib/bus-route-descriptions";
import { busScheduleRows } from "../lib/bus-schedule-rows";
import { buildTripSummary } from "../lib/bus-trip-summary";
import type {
  BusLocale,
  BusRouteSummary,
  BusScheduleVersionSummary,
  BusStaticPayload,
  BusTripSummary,
} from "../lib/bus-types";
import { type BusRelease, indexBusCalendar } from "./bus-operating-calendar";
import { loadPublishedBusCalendar } from "./bus-published-calendar";
import { buildBusVersionTopology } from "./bus-route-records";

type TripRow = Parameters<typeof buildTripSummary>[0];

function buildRelease(
  locale: BusLocale,
  payload: BusStaticPayload,
  version: BusScheduleVersionSummary,
  rows: TripRow[],
): BusRelease {
  const topology = buildBusVersionTopology(locale, payload);
  const routeIds = new Set(rows.map((row) => row.routeId));
  const routes = topology.routes
    .filter((route) => routeIds.has(route.id))
    .map((route) => buildRouteSummary(locale, route))
    .filter((route): route is BusRouteSummary => route != null);
  const byId = new Map(routes.map((route) => [route.id, route]));
  const trips: BusTripSummary[] = [];
  for (const row of rows) {
    const route = byId.get(row.routeId);
    if (route) trips.push(buildTripSummary(row, route));
  }
  return {
    locale,
    version,
    campuses: topology.campuses,
    routes,
    ...indexBusCalendar(payload, trips, locale),
    availableVersions: [version],
    notice: version.notice,
  };
}

async function publishedRelease(locale: BusLocale, bundled: boolean) {
  const { payload, importedAt } = await loadPublishedBusCalendar(bundled);
  const { key, windows } = payload.calendar;
  const rows: TripRow[] = [];
  for (const dayType of ["weekday", "saturday", "sunday"] as const) {
    for (const { routeId, position, stopTimes } of busScheduleRows(
      payload[`${dayType}_routes`],
    )) {
      rows.push({ id: rows.length + 1, dayType, routeId, position, stopTimes });
    }
  }
  // Legacy clients expect positive numeric IDs. The stable release identity
  // is its published key, and trip positions are local to that release.
  const id = 1 + Number.parseInt((await sha256Hex(key)).slice(0, 7), 16);
  return buildRelease(
    locale,
    payload,
    {
      id,
      key,
      importedAt,
      title: payload.message.message,
      notice: payload.message,
      effectiveFrom: new Date(windows[0].from).toISOString(),
      effectiveUntil: new Date(windows[windows.length - 1].until).toISOString(),
    },
    rows,
  );
}

export function getPublishedBusRelease(locale: BusLocale) {
  const bundled = getOptionalTrimmedEnv("BUS_CALENDAR_SOURCE") === "bundled";
  return cachedCatalogRuntimeData(
    `bus:timetable:${locale}`,
    bundled ? "bundled-v1" : "published-v1",
    getCanonicalOrigin(),
    () => publishedRelease(locale, bundled),
    { ttlMs: CACHE_POLICIES.busCalendar.freshSeconds * 1000 },
  );
}

export async function getBusRelease(input: {
  locale: BusLocale;
  versionKey?: string | null;
}) {
  const published = await getPublishedBusRelease(input.locale);
  if (!input.versionKey || input.versionKey === published.version?.key)
    return published;

  // Only an explicit historical link may select archived database rows.
  const archived = await prisma.busScheduleVersion.findUnique({
    where: { key: input.versionKey },
    select: {
      id: true,
      key: true,
      title: true,
      importedAt: true,
      effectiveFrom: true,
      effectiveUntil: true,
      sourceMessage: true,
      sourceUrl: true,
      rawJson: true,
      trips: {
        orderBy: [{ dayType: "asc" }, { routeId: "asc" }, { position: "asc" }],
        select: {
          id: true,
          routeId: true,
          dayType: true,
          position: true,
          stopTimes: true,
        },
      },
    },
  });
  if (!archived) return null;
  return buildRelease(
    input.locale,
    archived.rawJson as BusStaticPayload,
    {
      id: archived.id,
      key: archived.key,
      title: archived.title,
      importedAt: archived.importedAt.toISOString(),
      effectiveFrom: archived.effectiveFrom?.toISOString() ?? null,
      effectiveUntil: archived.effectiveUntil?.toISOString() ?? null,
      notice:
        archived.sourceMessage || archived.sourceUrl
          ? { message: archived.sourceMessage, url: archived.sourceUrl }
          : null,
    },
    archived.trips,
  );
}
