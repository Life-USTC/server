import type { CalendarConflictInterval } from "@/features/calendar/lib/calendar-conflict-interval";
import { getCatalogDetailCacheRevision } from "@/features/catalog/server/catalog-detail-cache-revision";
import { PUBLIC_CATALOG_RUNTIME_CACHE_TTL_MS } from "@/features/catalog/server/catalog-runtime-cache";
import type { Prisma } from "@/generated/prisma/client";
import { sha256Base64Url } from "@/lib/crypto/web-crypto";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { cachedPublicRuntimeData } from "@/lib/public-runtime-cache";
import {
  formatModernShanghaiTimestamp,
  formatShanghaiTimestamp,
} from "@/lib/time/shanghai-format";
import { youngEventConflictIntervals } from "../lib/young-event-conflict-intervals";
import { youngModuleLabel } from "../lib/young-module";
import {
  type buildYoungEventListQuery,
  readYoungSearch,
} from "./young-event-query";
import type { YoungCalendarEvent } from "./young-event-service";

type EventQuery = ReturnType<typeof buildYoungEventListQuery>;
type CalendarRow = [
  string,
  string,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
  boolean,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
];

const calendarSelect = {
  youngId: true,
  name: true,
  startAt: true,
  endAt: true,
  applyStartAt: true,
  applyEndAt: true,
  location: true,
  sourceMissing: true,
  moduleCode: true,
  module: true,
  categoryCode: true,
  formCode: true,
  places: true,
} satisfies Prisma.YoungEventSelect;
type CalendarFacts = Prisma.YoungEventGetPayload<{
  select: typeof calendarSelect;
}>;

function timestamp(value: string): Date {
  // PrismaPg converts both PostgreSQL timestamp types to UTC strings.
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()))
    throw new Error("Invalid Young event timestamp");
  return date;
}

function calendarDate(value: Date | null): string | null {
  return value == null ? null : formatShanghaiTimestamp(value);
}

function toCalendarEvent(record: CalendarFacts): YoungCalendarEvent {
  const { startAt: start, endAt: end } = record;
  const modernStart = start && formatModernShanghaiTimestamp(start);
  const modernEnd = end && formatModernShanghaiTimestamp(end);
  const startAt = modernStart ?? calendarDate(start);
  const endAt = modernEnd ?? calendarDate(end);
  // Reuse the formatted timestamps when the envelope was derived from Dates.
  // Historical timestamps and source place slots still use the normal parser.
  let envelope: CalendarConflictInterval | null | undefined;
  if (start && end && modernStart && modernEnd) {
    envelope = end > start ? { startAt: modernStart, endAt: modernEnd } : null;
  }
  return {
    youngId: record.youngId,
    name: record.name,
    startAt,
    endAt,
    applyStartAt: calendarDate(record.applyStartAt),
    applyEndAt: calendarDate(record.applyEndAt),
    location: record.location,
    sourceMissing: record.sourceMissing,
    module: youngModuleLabel(record.moduleCode, record.module),
    conflictIntervals: youngEventConflictIntervals(
      {
        startAt,
        endAt,
        categoryCode: record.categoryCode,
        formCode: record.formCode,
        places: record.places,
      },
      envelope,
    ),
  };
}

function unmarshalCalendarRow([
  youngId,
  name,
  startAt,
  endAt,
  applyStartAt,
  applyEndAt,
  location,
  sourceMissing,
  moduleCode,
  module,
  categoryCode,
  formCode,
  places,
]: CalendarRow): CalendarFacts {
  return {
    youngId,
    name,
    startAt: startAt == null ? null : timestamp(startAt),
    endAt: endAt == null ? null : timestamp(endAt),
    applyStartAt: applyStartAt == null ? null : timestamp(applyStartAt),
    applyEndAt: applyEndAt == null ? null : timestamp(applyEndAt),
    location,
    sourceMissing,
    moduleCode,
    module,
    categoryCode,
    formCode,
    places: places == null ? null : JSON.parse(places),
  };
}

function scalarCalendarReads({ filters, dateRange }: EventQuery) {
  // Column names and operators are fixed here. Every input value is bound.
  const args: (string | boolean)[] = [];
  const argTypes: { scalarType: "string" | "boolean"; arity: "scalar" }[] = [];
  function bind(value: string | boolean) {
    args.push(value);
    argTypes.push({
      scalarType: typeof value === "boolean" ? "boolean" : "string",
      arity: "scalar",
    });
    return `$${args.length}`;
  }
  const base: string[] = [];
  if (filters.active != null) base.push(`"isActive" = ${bind(filters.active)}`);
  for (const field of ["category", "activityLevel"] as const) {
    const value = filters[field];
    if (value) base.push(`"${field}" = ${bind(value)}`);
  }
  // Match Prisma's insensitive contains semantics, including SQL wildcards.
  const start =
    dateRange.timeBasis === "registration" ? '"applyStartAt"' : '"startAt"';
  const end =
    dateRange.timeBasis === "registration" ? '"applyEndAt"' : '"endAt"';
  const unknown = {
    sql: `SELECT COUNT(*) FROM "YoungEvent" WHERE ${[...base, `${start} IS NULL`].join(" AND ")}`,
    args: [...args],
    argTypes: [...argTypes],
  };
  const known = [...base];
  if (dateRange.hasRange) known.push(`${start} IS NOT NULL`);
  if (dateRange.to)
    known.push(`${start} <= ${bind(dateRange.to.toISOString())}::timestamp`);
  if (dateRange.from) {
    const from = `${bind(dateRange.from.toISOString())}::timestamp`;
    known.push(`(${end} > ${from} OR ${start} >= ${from})`);
  }
  const order = dateRange.hasRange
    ? `${start} ASC, "youngId" ASC`
    : '"isActive" DESC, "startAt" DESC NULLS LAST, "youngId" ASC';
  const events = {
    sql: `SELECT "youngId", "name", "startAt", "endAt", "applyStartAt", "applyEndAt", "location", "sourceMissing", "moduleCode", "module", "categoryCode", "formCode", "places" FROM "YoungEvent"${known.length ? ` WHERE ${known.join(" AND ")}` : ""} ORDER BY ${order}`,
    args,
    argTypes,
  };
  return {
    async loadRecords() {
      const records = await withRuntimeDatabaseAdapter("app", (adapter) =>
        adapter.queryRaw(events),
      );
      return (records.rows as CalendarRow[]).map(unmarshalCalendarRow);
    },
    async countUnknown() {
      const count = await withRuntimeDatabaseAdapter("app", (adapter) =>
        adapter.queryRaw(unknown),
      );
      const value = Number(count.rows[0]?.[0]);
      if (!Number.isSafeInteger(value) || value < 0)
        throw new Error("Invalid Young unknown-date count");
      return value;
    },
  };
}

async function cachedUnknownDateCount(
  where: Prisma.YoungEventWhereInput,
  load: () => Promise<number>,
) {
  const [revision, digest] = await Promise.all([
    getCatalogDetailCacheRevision(),
    sha256Base64Url(JSON.stringify(where)),
  ]);
  if (revision === null) return load();
  // Range changes reuse the count within an isolate. A cold isolate can query
  // the count alongside the dated rows without waiting for another cache read.
  return cachedPublicRuntimeData(
    "catalog:young-calendar-unknown-count",
    `${revision}:${digest}`,
    PUBLIC_CATALOG_RUNTIME_CACHE_TTL_MS,
    load,
  );
}

/** Public snapshot facts only; private calendar data retains its RLS use-cases. */
export async function readYoungCalendarFacts(query: EventQuery) {
  const { filters, where, unknownWhere, dateOrderBy } = query;
  return readYoungSearch(query.searching, async (db) => {
    // Module aliases and organizer membership share the list predicates.
    // Scalar ranges retain their compact driver projection.
    const { loadRecords, countUnknown } =
      filters.organizerIds.length ||
      filters.organizationId ||
      filters.module ||
      filters.search
        ? {
            loadRecords: () =>
              db.youngEvent.findMany({
                where,
                orderBy: dateOrderBy,
                select: calendarSelect,
              }),
            countUnknown: () => db.youngEvent.count({ where: unknownWhere }),
          }
        : scalarCalendarReads(query);

    const [records, unknownDateCount] = await Promise.all([
      loadRecords(),
      query.searching
        ? countUnknown()
        : cachedUnknownDateCount(unknownWhere, countUnknown),
    ]);
    return { data: records.map(toCalendarEvent), unknownDateCount };
  });
}

/** Keep the source timestamp cached separately from its moving freshness state. */
export function readYoungSyncedAt(): Promise<number | null> {
  return withRuntimeDatabaseAdapter("app", async (adapter) => {
    const result = await adapter.queryRaw({
      sql: 'SELECT "youngSyncedAt" FROM "StaticImportState" WHERE "id" = $1',
      args: ["global"],
      argTypes: [{ scalarType: "string", arity: "scalar" }],
    });
    const value = result.rows[0]?.[0] as string | null | undefined;
    return value == null ? null : timestamp(value).getTime();
  });
}
