import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { getCanonicalOrigin } from "@/lib/site-url";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import { youngEventConflictIntervals } from "../lib/young-event-conflict-intervals";
import type { buildYoungEventListQuery } from "./young-event-query";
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
];

function timestamp(value: string): Date {
  // PrismaPg converts both PostgreSQL timestamp types to UTC strings.
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()))
    throw new Error("Invalid Young event timestamp");
  return date;
}

function calendarDate(value: string | null): string | null {
  return value == null ? null : formatShanghaiTimestamp(timestamp(value));
}

/** Public snapshot facts only; private calendar data retains its RLS use-cases. */
export function readYoungCalendarFacts({ filters, dateRange }: EventQuery) {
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
  for (const field of [
    "category",
    "module",
    "activityLevel",
    "organizerId",
  ] as const) {
    const value = filters[field];
    if (value) base.push(`"${field}" = ${bind(value)}`);
  }
  // Match Prisma's insensitive contains semantics, including SQL wildcards.
  if (filters.search) base.push(`"name" ILIKE ${bind(`%${filters.search}%`)}`);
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
    sql: `SELECT "youngId", "name", "startAt", "endAt", "applyStartAt", "applyEndAt", "location", "sourceMissing", "module", "categoryCode", "formCode", "places" FROM "YoungEvent"${known.length ? ` WHERE ${known.join(" AND ")}` : ""} ORDER BY ${order}`,
    args,
    argTypes,
  };
  return withRuntimeDatabaseAdapter("app", async (adapter) => {
    const [records, unknownDateCount] = await Promise.all([
      adapter.queryRaw(events),
      // Moving the visible range does not change this count. The catalog
      // revision still fences the count and the dated rows on import.
      cachedCatalogRuntimeData(
        "catalog:young-events-list",
        JSON.stringify({
          shape: "calendar-unknown-count-v1",
          filters,
          timeBasis: dateRange.timeBasis,
        }),
        getCanonicalOrigin(),
        async () => {
          const count = await withRuntimeDatabaseAdapter("app", (client) =>
            client.queryRaw(unknown),
          );
          const value = Number(count.rows[0]?.[0]);
          if (!Number.isSafeInteger(value) || value < 0)
            throw new Error("Invalid Young unknown-date count");
          return value;
        },
      ),
    ]);
    const data: YoungCalendarEvent[] = (records.rows as CalendarRow[]).map(
      ([
        youngId,
        name,
        startAt,
        endAt,
        applyStartAt,
        applyEndAt,
        location,
        sourceMissing,
        module,
        categoryCode,
        formCode,
        places,
      ]) => {
        const activityStart = calendarDate(startAt);
        const activityEnd = calendarDate(endAt);
        return {
          youngId,
          name,
          startAt: activityStart,
          endAt: activityEnd,
          applyStartAt: calendarDate(applyStartAt),
          applyEndAt: calendarDate(applyEndAt),
          location,
          sourceMissing,
          module,
          conflictIntervals: youngEventConflictIntervals({
            startAt: activityStart,
            endAt: activityEnd,
            categoryCode,
            formCode,
            places: places == null ? null : JSON.parse(places),
          }),
        };
      },
    );
    return { data, unknownDateCount };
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
