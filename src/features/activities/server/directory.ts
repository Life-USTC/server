import { type ItemState, itemState } from "@/features/agent/lib/timeline";
import {
  itemSearch,
  openItemSql,
} from "@/features/agent/server/reviewed-search";
import {
  type CalendarConflictInterval,
  calendarConflictInterval,
} from "@/features/calendar/lib/calendar-conflict-interval";
import { youngCategories } from "@/features/young/lib/young-event-category";
import { youngStatusMatcher } from "@/features/young/lib/young-event-status";
import { youngWeekRange } from "@/features/young/lib/young-week";
import {
  buildYoungEventListQuery,
  readYoungSearch,
} from "@/features/young/server/young-event-query";
import {
  getYoungSourceFreshness,
  listYoungCalendarEvents,
  listYoungEvents,
  type YoungCalendarEvent,
  type YoungEventListInput,
  type YoungWebEventSummary,
  youngDirectoryReader,
} from "@/features/young/server/young-event-service";
import { Prisma } from "@/generated/prisma/client";
import { getMessages } from "@/i18n/messages.server";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import { prisma } from "@/lib/db/prisma";
import { normalizePagination } from "@/lib/pagination";
import { tableFilterValues } from "@/lib/table-filters";
import {
  endOfShanghaiDay,
  formatShanghaiTimestamp,
  startOfShanghaiDay,
} from "@/lib/time/shanghai-format";
import { standaloneActivitiesSql } from "./activity";
import { mergeActivityWindows } from "./merge-activity-windows";

export type ActivitySourceFilter = "all" | "young" | "notice";

export function activitySourceFilter(
  value: string | null,
): ActivitySourceFilter {
  return value === "young" || value === "notice" ? value : "all";
}

export type NoticeActivityDirectoryRow = {
  source: "notice";
  activityId: string;
  publicationId: string;
  name: string;
  location: string | null;
  startAt: string | null;
  endAt: string | null;
  startDay: boolean;
  endDay: boolean;
  state: ItemState;
  change: "announcement" | "update" | "cancelled" | "resolved";
};

export type ActivityDirectoryRow =
  YoungWebEventSummary | NoticeActivityDirectoryRow;

export type NoticeActivityCalendarRow = NoticeActivityDirectoryRow & {
  applyStartAt: null;
  applyEndAt: null;
  sourceMissing: false;
  module?: string | null;
  conflictIntervals?: CalendarConflictInterval[];
};

export type ActivityCalendarEvent =
  YoungCalendarEvent | NoticeActivityCalendarRow;

type CalendarInput = Parameters<typeof listYoungCalendarEvents>[0];

type RankedRow<T> = {
  preferred: boolean;
  active: boolean;
  row: T;
};

type NoticeRow = Pick<
  NoticeActivityDirectoryRow,
  "activityId" | "publicationId" | "startDay" | "endDay" | "change"
> & {
  title: string;
  locations: string[];
  startsAt: Date | null;
  endsAt: Date | null;
  preferred: boolean;
  active: boolean;
};

function noticeRow(
  record: Omit<NoticeRow, "active" | "preferred">,
  now: Date,
): NoticeActivityDirectoryRow {
  return {
    source: "notice",
    activityId: record.activityId,
    publicationId: record.publicationId,
    name: record.title,
    location: record.locations.join(" · ") || null,
    startAt: record.startsAt && formatShanghaiTimestamp(record.startsAt),
    endAt: record.endsAt && formatShanghaiTimestamp(record.endsAt),
    startDay: record.startDay,
    endDay: record.endDay,
    state: itemState(record, now),
    change: record.change,
  };
}

function noticeCalendarRow(
  record: NoticeRow,
  now: Date,
): NoticeActivityCalendarRow {
  const row = noticeRow(record, now);
  const interval =
    !row.startDay &&
    !row.endDay &&
    row.change !== "cancelled" &&
    row.change !== "resolved"
      ? calendarConflictInterval(row.startAt, row.endAt)
      : null;
  return {
    ...row,
    applyStartAt: null,
    applyEndAt: null,
    sourceMissing: false,
    conflictIntervals: interval ? [interval] : [],
  };
}

function noticeSupportsFilters(input: YoungEventListInput) {
  const table = input.tableFilters ?? {};
  const categories = table.category
    ? tableFilterValues(table.category).map(decodeURIComponent)
    : input.category
      ? [input.category]
      : [];
  return (
    input.activityView !== "series" &&
    (categories.length === 0 ||
      categories.includes(youngCategories.standalone)) &&
    !input.module &&
    !table.module &&
    !input.activityLevel &&
    !table.activityLevel &&
    !input.organizerId?.length &&
    !table.organizerId &&
    !input.organizationId &&
    input.active == null &&
    tableFilterValues(table.active).length !== 1 &&
    !table.capacity &&
    !table.appliedCount &&
    input.timeBasis !== "registration" &&
    table.timeBasis !== "registration" &&
    table.order !== "closing"
  );
}

function noticeStartFilter(table: Record<string, string>) {
  if (!table.startAt) return Prisma.empty;
  const day = table.startAt;
  const start = startOfShanghaiDay(day);
  const end = endOfShanghaiDay(day);
  switch (table.startAtOp) {
    case "ne":
      return Prisma.sql`AND NOT (i."startsAt" BETWEEN ${start} AND ${end})`;
    case "gt":
      return Prisma.sql`AND i."startsAt" > ${end}`;
    case "gte":
      return Prisma.sql`AND i."startsAt" >= ${start}`;
    case "lt":
      return Prisma.sql`AND i."startsAt" < ${start}`;
    case "lte":
      return Prisma.sql`AND i."startsAt" <= ${end}`;
    case "between":
      return Prisma.sql`AND i."startsAt" BETWEEN ${start} AND ${endOfShanghaiDay(table.startAtMax)}`;
    default:
      return Prisma.sql`AND i."startsAt" BETWEEN ${start} AND ${end}`;
  }
}

function noticeStatusFilter(input: YoungEventListInput, now: Date) {
  const text = input.tableFilters?.status;
  const labels = input.tableStatusLabels;
  if (!text || !labels) return Prisma.empty;
  const matcher = youngStatusMatcher(text, labels.copy);
  const { state } = getMessages(labels.locale).campusUpdates;
  const states = Object.keys(state) as ItemState[];
  const aliases: Partial<Record<ItemState, string>> = {
    upcoming: labels.copy.activityUpcoming,
    today: labels.copy.activityOngoing,
    active: labels.copy.activityOngoing,
    ended: labels.copy.statusClosed,
    past: labels.copy.statusClosed,
  };
  const matching = states.filter((key) =>
    [state[key], aliases[key]].some((label) => label && matcher.matches(label)),
  );
  if (!matching.length) return Prisma.sql`AND false`;
  return Prisma.sql`AND (
    CASE WHEN i.change IN ('cancelled', 'resolved') THEN i.change
      WHEN i."endsAt" <= ${now} THEN 'ended'
      WHEN i."endsAt" IS NULL AND i."startsAt" < ${startOfShanghaiDay(now)} THEN 'past'
      WHEN i."startsAt" > ${now} THEN 'upcoming'
      WHEN i."startsAt" IS NOT NULL AND i."endsAt" IS NOT NULL THEN 'active'
      WHEN i."endsAt" IS NOT NULL THEN 'due'
      WHEN i."startsAt" IS NOT NULL THEN 'today'
      ELSE 'undated'
    END
  ) IN (${Prisma.join(matching)})`;
}

function noticeViewFilter(view: YoungEventListInput["activityView"]) {
  if (view !== "single" && view !== "long-term") return Prisma.empty;
  const spansDays = Prisma.sql`COALESCE(
    ((i."startsAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai')::date <>
    (((i."endsAt" - CASE WHEN i."endDay" THEN INTERVAL '1 millisecond'
      ELSE INTERVAL '0 milliseconds' END) AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai')::date,
    false
  )`;
  return view === "long-term"
    ? Prisma.sql`AND ${spansDays}`
    : Prisma.sql`AND NOT ${spansDays}`;
}

function noticeScope(input: YoungEventListInput, now: Date) {
  const table = input.tableFilters ?? {};
  const query = table.search?.trim() || input.search?.trim();
  const order = table.order;
  const range = buildYoungEventListQuery(input, now).dateRange;
  const week = order === "week" ? youngWeekRange(now) : undefined;
  const active = Prisma.sql`COALESCE(${openItemSql(now)}, false)`;
  const preferred =
    query && !order && !range.hasRange
      ? Prisma.sql`i.title ILIKE ${`%${query}%`}`
      : Prisma.sql`false`;
  const sorting =
    order || range.hasRange
      ? Prisma.sql`i."startsAt" ASC NULLS LAST, i."activityId"`
      : Prisma.sql`preferred DESC, active DESC, i."startsAt" DESC NULLS LAST, i."activityId"`;
  const matches = Prisma.sql`
    SELECT i."activityId", i."publicationId", i.title, i.locations,
      i."startsAt", i."endsAt", i."startDay", i."endDay", i.change,
      ${active} AS active, ${preferred} AS preferred
    FROM (${standaloneActivitiesSql()}) i
    WHERE true
      ${noticeViewFilter(input.activityView)}
      ${query ? Prisma.sql`AND ${itemSearch(query, !range.hasRange)}` : Prisma.empty}
      ${table.location ? Prisma.sql`AND array_to_string(i.locations, ' · ') ILIKE ${`%${table.location}%`}` : Prisma.empty}
      ${input.dateUnknown === true ? Prisma.sql`AND i."startsAt" IS NULL` : Prisma.empty}
      ${input.dateUnknown === false || range.hasRange ? Prisma.sql`AND i."startsAt" IS NOT NULL` : Prisma.empty}
      ${week ? Prisma.sql`AND i."startsAt" >= ${week.gte} AND i."startsAt" < ${week.lt}` : Prisma.empty}
      ${order === "soon" ? Prisma.sql`AND ${active} AND i."startsAt" > ${now}` : Prisma.empty}
      ${range.from ? Prisma.sql`AND (i."startsAt" >= ${range.from} OR i."endsAt" > ${range.from})` : Prisma.empty}
      ${range.to ? Prisma.sql`AND i."startsAt" <= ${range.to}` : Prisma.empty}
      ${noticeStartFilter(table)}
      ${noticeStatusFilter(input, now)}`;
  return { matches, sorted: Prisma.sql`${matches} ORDER BY ${sorting}` };
}

function compareDirectoryRows(
  young: RankedRow<YoungWebEventSummary>,
  notice: RankedRow<NoticeActivityDirectoryRow>,
  chronological: boolean,
) {
  const youngStart = young.row.startAt;
  const noticeStart = notice.row.startAt;
  if (!chronological) {
    const scope =
      Number(notice.preferred) - Number(young.preferred) ||
      Number(notice.active) - Number(young.active);
    if (scope) return scope;
  }
  if (youngStart === noticeStart) return -1;
  if (!youngStart) return 1;
  if (!noticeStart) return -1;
  const delta = Date.parse(youngStart) - Date.parse(noticeStart);
  return (chronological ? delta : -delta) || -1;
}

export async function listActivityDirectory(
  input: YoungEventListInput,
  sourceFilter: ActivitySourceFilter,
) {
  const supportsNotices = noticeSupportsFilters(input);
  if (
    sourceFilter !== "notice" &&
    (sourceFilter === "young" || !supportsNotices)
  ) {
    return listYoungEvents(input, "window");
  }

  const now = new Date();
  const { page, pageSize, skip } = normalizePagination(input);
  recordPublicDataDeadline(+now);

  const notices = supportsNotices ? noticeScope(input, now) : null;
  const ordered = Boolean(
    input.tableFilters?.order || input.dateFrom || input.dateTo,
  );
  const readNotices =
    (db: Prisma.TransactionClient) => async (offset: number, limit: number) => {
      if (!notices) return [];
      const rows = await db.$queryRaw<NoticeRow[]>(Prisma.sql`
        ${notices.sorted} LIMIT ${limit} OFFSET ${offset}`);
      return rows.map(({ active, preferred, ...row }) => ({
        active,
        preferred,
        row: noticeRow(row, now),
      }));
    };
  const dataPromise =
    sourceFilter === "notice"
      ? readNotices(prisma)(skip, pageSize + 1)
      : readYoungSearch(true, async (db) => {
          const readYoung = youngDirectoryReader(db, input, now);
          const noticePrefix =
            skip && notices
              ? await db.$queryRaw<{ count: number }[]>(Prisma.sql`
          SELECT count(*)::int AS count
          FROM (SELECT 1 FROM (${notices.matches}) matches LIMIT ${skip}) prefix`)
              : [];
          return mergeActivityWindows(
            async (offset, limit, hydrate) =>
              (await readYoung(offset, limit, hydrate)).map((entry) => ({
                ...entry,
                active: entry.row.isActive,
              })),
            readNotices(db),
            (young, notice) => compareDirectoryRows(young, notice, ordered),
            skip,
            pageSize + 1,
            noticePrefix[0]?.count,
          );
        });
  const [data, source] = await Promise.all([
    dataPromise,
    getYoungSourceFreshness(),
  ]);

  return {
    data: data.slice(0, pageSize).map(({ row }) => row),
    pagination: { page, pageSize, hasNextPage: data.length > pageSize },
    source,
  };
}

export async function listActivityCalendar(
  input: CalendarInput,
  sourceFilter: ActivitySourceFilter,
) {
  if (
    sourceFilter !== "notice" &&
    (sourceFilter === "young" || !noticeSupportsFilters(input))
  ) {
    return listYoungCalendarEvents(input);
  }
  const now = new Date();
  recordPublicDataDeadline(+now);
  const scope = noticeSupportsFilters(input)
    ? noticeScope(input, now).sorted
    : null;
  const [young, notices, source] = await Promise.all([
    sourceFilter !== "notice" ? listYoungCalendarEvents(input) : null,
    scope ? prisma.$queryRaw<NoticeRow[]>(scope) : [],
    sourceFilter === "notice" ? getYoungSourceFreshness() : null,
  ]);
  const data: ActivityCalendarEvent[] = [
    ...(young?.data ?? []),
    ...notices.map((record) => noticeCalendarRow(record, now)),
  ];
  return {
    data: data.sort((a, b) => {
      const delta = Date.parse(a.startAt ?? "") - Date.parse(b.startAt ?? "");
      return (
        delta ||
        ("activityId" in a ? a.activityId : a.youngId).localeCompare(
          "activityId" in b ? b.activityId : b.youngId,
        )
      );
    }),
    source: young?.source ??
      source ?? { status: "unknown" as const, lastSyncedAt: null },
  };
}
