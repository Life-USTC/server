import {
  cachedCatalogRuntimeData,
  PUBLIC_CATALOG_RUNTIME_CACHE_TTL_MS,
} from "@/features/catalog/server/catalog-runtime-cache";
import { prisma } from "@/lib/db/prisma";
import { getCanonicalOrigin } from "@/lib/site-url";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { buildRouteSummary } from "../lib/bus-route-descriptions";
import { buildTripSummary } from "../lib/bus-trip-summary";
import type {
  BusRouteSummary,
  BusTimetableData,
  BusTimetableInput,
  BusTimetableSnapshot,
  BusTripSummary,
} from "../lib/bus-types";
import {
  type BusRelease,
  indexBusCalendar,
  resolveBusService,
} from "./bus-operating-calendar";
import { getBusPreference } from "./bus-preferences";
import { getBusVersionTopology } from "./bus-route-records";
import {
  type BusVersionRuntime,
  findEffectiveBusVersion,
  findEffectiveBusVersionFromRecords,
  listEnabledBusVersionRecords,
  summarizeBusVersions,
} from "./bus-version";

type StaticBusTimetableData = Omit<BusTimetableData, "preferences">;

const STATIC_BUS_TIMETABLE_CACHE_TTL_MS = PUBLIC_CATALOG_RUNTIME_CACHE_TTL_MS;

function busVersionNotice(version: {
  sourceMessage?: string | null;
  sourceUrl?: string | null;
}) {
  return version.sourceMessage || version.sourceUrl
    ? {
        message: version.sourceMessage ?? null,
        url: version.sourceUrl ?? null,
      }
    : null;
}

function getStaticBusTimetableCacheKey(input: {
  dateKey: string;
  locale: string;
  versionKey?: string | null;
}) {
  return JSON.stringify([
    "calendar-v1",
    input.locale,
    input.dateKey,
    input.versionKey == null
      ? { type: "auto" }
      : { key: input.versionKey, type: "explicit" },
  ]);
}

async function loadStaticBusTimetableData(input: {
  locale: BusTimetableInput["locale"];
  version: BusVersionRuntime;
  versionRecords: BusVersionRuntime[];
}): Promise<BusRelease | null> {
  const [topology, tripRows] = await Promise.all([
    getBusVersionTopology(input.locale ?? "zh-cn", input.version.id),
    prisma.busTrip.findMany({
      where: { versionId: input.version.id },
      orderBy: [{ dayType: "asc" }, { routeId: "asc" }, { position: "asc" }],
    }),
  ]);
  if (!topology) return null;

  const locale = input.locale ?? "zh-cn";
  const versionRouteIds = new Set(tripRows.map((trip) => trip.routeId));
  const routes = topology.routes
    .filter((record) => versionRouteIds.has(record.id))
    .map((record) => buildRouteSummary(locale, record))
    .filter((record): record is BusRouteSummary => record != null);

  const routeMap = new Map(routes.map((route) => [route.id, route] as const));
  const trips = tripRows
    .map((trip) => {
      const route = routeMap.get(trip.routeId);
      if (!route) return null;
      return buildTripSummary(trip, route);
    })
    .filter((trip): trip is BusTripSummary => trip != null);

  return {
    locale,
    version: {
      id: input.version.id,
      key: input.version.key,
      title: input.version.title,
      effectiveFrom: input.version.effectiveFrom?.toISOString() ?? null,
      effectiveUntil: input.version.effectiveUntil?.toISOString() ?? null,
      importedAt: input.version.importedAt.toISOString(),
      notice: busVersionNotice(input.version),
    },
    campuses: topology.campuses,
    routes,
    ...(topology.calendarPayload
      ? indexBusCalendar(topology.calendarPayload, trips, locale)
      : { trips }),
    availableVersions: summarizeBusVersions(input.versionRecords),
    notice: busVersionNotice(input.version),
  };
}

export async function getBusRelease(
  input: Omit<BusTimetableInput, "userId">,
): Promise<BusRelease | null> {
  const locale = input.locale ?? "zh-cn";
  const now = input.now ? shanghaiDayjs(input.now) : shanghaiDayjs();
  const dateKey = input.serviceDate ?? now.format("YYYY-MM-DD");
  const cacheKey = getStaticBusTimetableCacheKey({
    dateKey,
    locale,
    versionKey: input.versionKey,
  });

  const data = await cachedCatalogRuntimeData(
    `bus:timetable:${locale}`,
    cacheKey,
    getCanonicalOrigin(),
    async () => {
      // Selecting a timetable version is an origin read too. Do it only after
      // the shared result cache misses, never as a prerequisite to its key.
      const [versionRecords, explicitVersion] = await Promise.all([
        listEnabledBusVersionRecords(),
        input.versionKey
          ? findEffectiveBusVersion(dateKey, input.versionKey)
          : Promise.resolve(null),
      ]);
      const version = input.versionKey
        ? explicitVersion
        : findEffectiveBusVersionFromRecords(versionRecords, dateKey);
      if (!version) return null;
      return loadStaticBusTimetableData({
        locale,
        version,
        versionRecords,
      });
    },
    {
      shouldCacheResult: (result) => result !== null,
      ttlMs: STATIC_BUS_TIMETABLE_CACHE_TTL_MS,
    },
  );

  return data;
}

export async function getStaticBusTimetableData(
  input: Omit<BusTimetableInput, "userId">,
): Promise<StaticBusTimetableData | null> {
  const now = shanghaiDayjs(input.now);
  const release = await getBusRelease({ ...input, now: now.toISOString() });
  if (!release) return null;
  return {
    ...resolveBusService(
      release,
      input.serviceDate ?? now.format("YYYY-MM-DD"),
      {
        dated: Boolean(input.serviceDate),
        pinned: Boolean(input.versionKey),
      },
    ),
    fetchedAt: now.toISOString(),
  };
}

export async function getBusTimetableData(
  input: BusTimetableInput,
): Promise<BusTimetableData | null> {
  const [data, preference] = await Promise.all([
    getStaticBusTimetableData(input),
    getBusPreference(input.userId ?? null),
  ]);
  if (!data) return null;

  return { ...data, preferences: preference };
}

export async function getBusTimetableSnapshot(
  input: Pick<BusTimetableInput, "locale" | "userId" | "now">,
): Promise<BusTimetableSnapshot | null> {
  const now = shanghaiDayjs(input.now);
  const serviceDate = now.format("YYYY-MM-DD");
  const [release, preferences] = await Promise.all([
    getBusRelease({
      locale: input.locale,
      serviceDate,
      now: now.toISOString(),
    }),
    getBusPreference(input.userId ?? null),
  ]);
  if (!release) return null;

  // A stop can open tomorrow. Validate links against the same release as
  // today's results without sending any trips from another operating day.
  return {
    data: {
      ...resolveBusService(release, serviceDate, { dated: true }),
      fetchedAt: now.toISOString(),
      preferences,
      journeyStopIds: release.routes.map((route) =>
        route.stops.map((stop) => stop.campus.id),
      ),
    },
  };
}
