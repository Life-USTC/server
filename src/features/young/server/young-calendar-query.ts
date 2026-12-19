import type { CalendarConflictInterval } from "@/features/calendar/lib/calendar-conflict-interval";
import type { Prisma } from "@/generated/prisma/client";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import {
  formatModernShanghaiTimestamp,
  formatShanghaiTimestamp,
} from "@/lib/time/shanghai-format";
import { youngEventConflictIntervals } from "../lib/young-event-conflict-intervals";
import { youngModuleLabel } from "../lib/young-module";
import { youngOrganizationSourceId } from "../lib/young-organization-filter";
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

async function readScalarCalendarRecords({ filters, dateRange }: EventQuery) {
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
  const predicates: string[] = [];
  if (filters.active != null)
    predicates.push(`"isActive" = ${bind(filters.active)}`);
  for (const field of ["category", "activityLevel"] as const) {
    const value = filters[field];
    if (value) predicates.push(`"${field}" = ${bind(value)}`);
  }
  if (filters.organizerIds.length) {
    const ids = filters.organizerIds.map(bind);
    predicates.push(`"organizerId" IN (${ids.join(", ")})`);
  }
  const start =
    dateRange.timeBasis === "registration" ? '"applyStartAt"' : '"startAt"';
  const end =
    dateRange.timeBasis === "registration" ? '"applyEndAt"' : '"endAt"';
  if (dateRange.hasRange) predicates.push(`${start} IS NOT NULL`);
  if (dateRange.to)
    predicates.push(
      `${start} <= ${bind(dateRange.to.toISOString())}::timestamp`,
    );
  if (dateRange.from) {
    const from = `${bind(dateRange.from.toISOString())}::timestamp`;
    predicates.push(`(${end} > ${from} OR ${start} >= ${from})`);
  }
  const order = dateRange.hasRange
    ? `${start} ASC, "youngId" ASC`
    : '"isActive" DESC, "startAt" DESC NULLS LAST, "youngId" ASC';
  const records = await withRuntimeDatabaseAdapter("app", (adapter) =>
    adapter.queryRaw({
      sql: `SELECT "youngId", "name", "startAt", "endAt", "applyStartAt", "applyEndAt", "location", "sourceMissing", "moduleCode", "module", "categoryCode", "formCode", "places" FROM "YoungEvent"${predicates.length ? ` WHERE ${predicates.join(" AND ")}` : ""} ORDER BY ${order}`,
      args,
      argTypes,
    }),
  );
  return (records.rows as CalendarRow[]).map(unmarshalCalendarRow);
}

/** Public snapshot facts only; private calendar data retains its RLS use-cases. */
export async function readYoungCalendarFacts(query: EventQuery) {
  const { filters, where, dateOrderBy } = query;
  return readYoungSearch(query.searching, async (db) => {
    // Only legacy IDs refer directly to YoungEvent.organizerId. Keep every
    // school selection (including mixed choices) on the list's membership
    // and department fallback predicates.
    const records =
      filters.organizerIds.some(
        (id) => youngOrganizationSourceId(id) !== null,
      ) ||
      filters.organizationId ||
      filters.module ||
      filters.search
        ? await db.youngEvent.findMany({
            where,
            orderBy: dateOrderBy,
            select: calendarSelect,
          })
        : await readScalarCalendarRecords(query);
    return records.map(toCalendarEvent);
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
