import { publicSearchTerms } from "@/features/search/lib/public-search";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { RUNTIME_DATABASE_CONNECTION_TIMEOUT_MS } from "@/lib/db/prisma-adapter";
import { ilike } from "@/lib/query-filter-helpers";
import { tableFilterValues } from "@/lib/table-filters";
import { parseDateInput } from "@/lib/time/parse-date-input";
import {
  endOfShanghaiDay,
  startOfShanghaiDay,
} from "@/lib/time/shanghai-format";
import { youngCategories } from "../lib/young-event-category";
import { youngEventViewCategories } from "../lib/young-event-view";
import { matchYoungModule, youngModules } from "../lib/young-module";
import { youngWeekRange } from "../lib/young-week";
import type {
  YoungEventListInput,
  YoungEventTimeBasis,
} from "./young-event-service";
import {
  schoolOrganizationWhere,
  youngOrganizerWhere,
} from "./young-organization-query";
import {
  buildYoungTableWhere,
  youngCategoryWhere,
} from "./young-table-filter-query";

export function normalizeYoungEventFilters(input: YoungEventListInput) {
  return {
    active: input.active ?? undefined,
    category: input.category?.trim() || undefined,
    module: input.module?.trim() || undefined,
    activityLevel: input.activityLevel?.trim() || undefined,
    search: input.search?.trim() || undefined,
    organizerIds: Array.isArray(input.organizerId)
      ? input.organizerId
      : input.organizerId?.trim()
        ? [input.organizerId.trim()]
        : [],
    organizationId: input.organizationId?.trim() || undefined,
  };
}

export type NormalizedYoungEventFilters = ReturnType<
  typeof normalizeYoungEventFilters
>;

function eventDateField(timeBasis: YoungEventTimeBasis) {
  return timeBasis === "registration"
    ? { start: "applyStartAt" as const, end: "applyEndAt" as const }
    : { start: "startAt" as const, end: "endAt" as const };
}

function parseYoungDateBoundary(
  value: Date | string | null | undefined,
  boundary: "from" | "to",
): Date | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new RangeError("Invalid date");
    return value;
  }

  // A date-only query is a Shanghai calendar boundary. Passing the date
  // through parseDateInput first would interpret it as UTC midnight, which
  // would shift the requested day by eight hours.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const parsed = parseDateInput(`${value.trim()}T00:00:00`);
    if (!(parsed instanceof Date)) throw new RangeError("Invalid date");
    if (boundary === "from") return startOfShanghaiDay(parsed);
    return endOfShanghaiDay(parsed);
  }

  const parsed = parseDateInput(value);
  if (!(parsed instanceof Date)) throw new RangeError("Invalid date");
  return parsed;
}

function buildDateRangeWhere(input: YoungEventListInput): {
  known: Prisma.YoungEventWhereInput;
  unknown: Prisma.YoungEventWhereInput;
  hasRange: boolean;
  timeBasis: YoungEventTimeBasis;
  from: Date | null;
  to: Date | null;
} {
  const timeBasis = input.timeBasis ?? "activity";
  const fields = eventDateField(timeBasis);
  const from = parseYoungDateBoundary(input.dateFrom, "from");
  const to = parseYoungDateBoundary(input.dateTo, "to");
  if (from && to && from.getTime() > to.getTime()) {
    throw new RangeError("dateFrom must be before or equal to dateTo");
  }

  if (from && to && to.getTime() - from.getTime() > 366 * 86400000) {
    throw new RangeError("Date range must be at most 366 days");
  }
  if (input.dateUnknown && (from || to))
    throw new RangeError(
      "Unknown-date filtering cannot be combined with date bounds",
    );
  const startFilter: Prisma.DateTimeNullableFilter = { not: null };
  if (to) startFilter.lte = to;
  const lower: Prisma.YoungEventWhereInput = from
    ? {
        OR: [{ [fields.end]: { gt: from } }, { [fields.start]: { gte: from } }],
      }
    : {};
  return {
    from,
    to,
    known: { AND: [{ [fields.start]: startFilter }, lower] },
    unknown: { [fields.start]: null },
    hasRange: from != null || to != null,
    timeBasis,
  };
}

function buildEventWhere(input: NormalizedYoungEventFilters) {
  const where: Prisma.YoungEventWhereInput = {};
  if (input.active != null) where.isActive = input.active;
  const category = input.category;
  if (category) where.category = category;
  const activityLevel = input.activityLevel;
  if (activityLevel) where.activityLevel = activityLevel;
  if (input.organizerIds.length)
    Object.assign(where, youngOrganizerWhere(input.organizerIds));
  return where;
}

function youngModuleWhere(values: string[]): Prisma.YoungEventWhereInput {
  const codes: string[] = [];
  const legacy: string[] = [];
  const other: string[] = [];
  for (const value of values) {
    const item = matchYoungModule(value);
    if (item) {
      codes.push(item.code);
      legacy.push(item.code, item.short, item.label);
    } else {
      other.push(value);
    }
  }
  const matches: Prisma.YoungEventWhereInput[] = [];
  if (codes.length) {
    matches.push(
      { moduleCode: { in: codes } },
      {
        OR: [{ moduleCode: null }, { moduleCode: "" }],
        module: { in: legacy },
      },
    );
  }
  if (other.length) {
    matches.push({
      OR: [
        { moduleCode: null },
        { moduleCode: { notIn: youngModules.map((item) => item.code) } },
      ],
      module: { in: other },
    });
  }
  return { OR: matches };
}

function youngEventSearch(query: string) {
  const groups = publicSearchTerms(query);
  const phrase = { name: ilike(query) };
  if (!groups.length) return { matches: phrase };

  const terms = groups.map(({ word, aliases }): Prisma.YoungEventWhereInput => {
    const contains = [
      ilike(word),
      ...aliases.map((term) => ({ contains: term })),
    ];
    const unit = { OR: contains.map((name) => ({ name })) };
    return {
      OR: [
        ...contains.flatMap((text) => [{ name: text }, { location: text }]),
        {
          organizationMembers: {
            some: { role: "organizing_unit", organization: unit },
          },
        },
        // Use the same legacy fallback as the public event summary.
        {
          departmentId: { not: null },
          organizationMembers: { none: { role: "organizing_unit" } },
          OR: contains.map((department) => ({ department })),
        },
      ],
    };
  });
  return { matches: { AND: terms }, preferred: phrase };
}

// Keep the phrase and fallback pages on one snapshot. The correlated unit
// predicates can cost more to JIT-compile than to run on the entire catalog.
// The setting lasts only for this transaction, never for the pooled connection.
export function readYoungSearch<T>(
  searching: boolean,
  read: (db: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!searching) return read(prisma);
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET LOCAL jit = off`;
      return read(tx);
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      // Allow the same connection startup time as a plain catalog query.
      maxWait: RUNTIME_DATABASE_CONNECTION_TIMEOUT_MS,
    },
  );
}

export function buildYoungEventListQuery(
  input: YoungEventListInput,
  now = new Date(),
) {
  const filters = normalizeYoungEventFilters(input);
  const eventWhere = input.tableFilters
    ? buildYoungTableWhere(input.tableFilters)
    : buildEventWhere(filters);
  const constraints: Prisma.YoungEventWhereInput[] = [eventWhere];
  const { activityView } = input;
  if (activityView)
    constraints.push(
      youngCategoryWhere(youngEventViewCategories(activityView)),
    );
  const order = input.tableFilters?.order;
  if (order) {
    // Only concrete sessions have a place in a chronological result.
    constraints.push({
      OR: [
        { seriesParentYoungId: { not: null } },
        { categoryCode: "0" },
        {
          AND: [
            {
              OR: [
                { categoryCode: null },
                { categoryCode: { notIn: ["0", "1"] } },
              ],
            },
            {
              OR: [
                { category: null },
                { category: { not: youngCategories.series } },
              ],
            },
          ],
        },
      ],
    });
    if (order === "week") constraints.push({ startAt: youngWeekRange(now) });
    // Exact moving cutoffs are applied in the status scan. Keep cache keys stable.
    else if (order === "soon")
      constraints.push({ startAt: { gte: startOfShanghaiDay(now) } });
    else constraints.push({ applyEndAt: { gt: startOfShanghaiDay(now) } });
  }
  const query = input.tableFilters?.search?.trim() || filters.search;
  const search = query ? youngEventSearch(query) : undefined;
  if (filters.organizationId)
    constraints.push(schoolOrganizationWhere([filters.organizationId]));
  const modules = input.tableFilters
    ? tableFilterValues(input.tableFilters.module)
    : filters.module
      ? [filters.module]
      : [];
  if (modules.length) constraints.push(youngModuleWhere(modules));
  const baseWhere = constraints.length > 1 ? { AND: constraints } : eventWhere;
  const dateRange = buildDateRangeWhere(input);
  const bothTimeBases =
    input.tableFilters != null &&
    (!input.tableFilters.timeBasis ||
      input.tableFilters.timeBasis.includes(","));
  const unknown: Prisma.YoungEventWhereInput = bothTimeBases
    ? { OR: [{ startAt: null }, { applyStartAt: null }] }
    : dateRange.unknown;
  const known: Prisma.YoungEventWhereInput = bothTimeBases
    ? { OR: [{ startAt: { not: null } }, { applyStartAt: { not: null } }] }
    : { NOT: dateRange.unknown };
  const scoped: Prisma.YoungEventWhereInput = input.dateUnknown
    ? { AND: [baseWhere, unknown] }
    : dateRange.hasRange
      ? { AND: [baseWhere, dateRange.known] }
      : input.dateUnknown === false
        ? { AND: [baseWhere, known] }
        : baseWhere;
  const where = search ? { AND: [scoped, search.matches] } : scoped;
  const unknownWhere: Prisma.YoungEventWhereInput = {
    AND: search ? [baseWhere, unknown, search.matches] : [baseWhere, unknown],
  };
  const dateOrderBy: Prisma.YoungEventOrderByWithRelationInput[] = order
    ? [
        order === "closing" ? { applyEndAt: "asc" } : { startAt: "asc" },
        { youngId: "asc" },
      ]
    : dateRange.hasRange
      ? [
          {
            [dateRange.timeBasis === "registration"
              ? "applyStartAt"
              : "startAt"]: "asc" as const,
          },
          { youngId: "asc" as const },
        ]
      : [
          { isActive: "desc" as const },
          { startAt: { sort: "desc" as const, nulls: "last" as const } },
          { youngId: "asc" as const },
        ];

  return {
    activityView,
    where,
    unknownWhere,
    dateOrderBy,
    searching: Boolean(search?.preferred),
    preferred:
      !order && !dateRange.hasRange && search?.preferred
        ? { AND: [scoped, search.preferred] }
        : undefined,
    hasRange: dateRange.hasRange,
    filters,
    dateRange,
  };
}
