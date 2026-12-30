import type { CalendarConflictInterval } from "@/features/calendar/lib/calendar-conflict-interval";
import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { projectionColumns } from "@/lib/db/sql-literals";
import { isRecord } from "@/lib/is-record";
import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginatedResponse,
  type PaginationInput,
} from "@/lib/pagination";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import { getCanonicalOrigin } from "@/lib/site-url";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import { youngWebCategory } from "../lib/young-event-category";
import { youngEventConflictIntervals } from "../lib/young-event-conflict-intervals";
import type { YoungEventStatusFacts } from "../lib/young-event-status";
import type { YoungEventsView } from "../lib/young-event-view";
import { youngModuleLabel } from "../lib/young-module";
import {
  readYoungCalendarFacts,
  readYoungSyncedAt,
} from "./young-calendar-query";
import { youngEventImageUrl } from "./young-event-image-service";
import { buildYoungEventListQuery, readYoungSearch } from "./young-event-query";
import { cachedYoungMetadata } from "./young-metadata-cache";
import { readYoungDepartmentNames } from "./young-organizer-service";
import {
  noticeDeadline,
  readWebEventContext,
  readYoungFilteredPage,
  withYoungStatusFacts,
  type YoungStatusFilter,
  youngStatusSelect,
} from "./young-web-event-query";

export type YoungEventTimeBasis = "activity" | "registration";

export type YoungSourceFreshness = {
  status: "fresh" | "stale" | "unknown";
  lastSyncedAt: string | null;
};

/** One scheduled venue slot as recorded upstream (times are raw local text). */
export type YoungEventPlace = {
  placeInfo: string | null;
  placeSt: string | null;
  placeEt: string | null;
};

export type YoungEventSummary = {
  youngId: string;
  name: string;
  category: string | null;
  department: string | null;
  organizer: string | null;
  organizerId: string | null;
  organizingUnit?: YoungOrganizationReference;
  /** Role-aware organization units in Web list projections. */
  organizers?: YoungOrganizationReference[];
  status: string | null;
  activityStatusCode: string | null;
  signupStatusCode: string | null;
  requiresSignup: boolean | null;
  categoryCode: string | null;
  moduleCode: string | null;
  formCode: string | null;
  activityLevelCode: string | null;
  departmentId: string | null;
  upstreamOrganizerIds: string[];
  upstreamSponsorIds: string[];
  tagIds: string[];
  signupScopeCode: string | null;
  signupDepartmentIds: string[];
  requiresSignupInfo: boolean | null;
  allowedAttachmentTypes: string[];
  isOnline: boolean | null;
  onlineMeetingInfo: string | null;
  externalSponsor: string | null;
  location: string | null;
  imageUrl: string | null;
  hours: number | null;
  capacity: number | null;
  appliedCount: number | null;
  startAt: string | null;
  endAt: string | null;
  conflictIntervals?: CalendarConflictInterval[];
  applyStartAt: string | null;
  applyEndAt: string | null;
  isActive: boolean;
  sourceMissing: boolean;
  lastSeenAt: string | null;
  createdAt: string | null;
  activityLevel: string | null;
  module: string | null;
  form: string | null;
  grades: string | null;
  sponsor: string | null;
  contactName: string | null;
  contactTel: string | null;
  duration: number | null;
  serviceHour: number | null;
  sumHours: number | null;
  sumPersons: number | null;
  partakeNum: number | null;
  favCount: number | null;
  limitNum: number | null;
  createdAtUpstream: string | null;
  auditedAt: string | null;
  updatedAtUpstream: string | null;
  places: YoungEventPlace[] | null;
};

/** Public calendar facts shared by the grid, agenda, and personal conflict overlay. */
export type YoungCalendarEvent = Pick<
  YoungEventSummary,
  | "youngId"
  | "name"
  | "startAt"
  | "endAt"
  | "conflictIntervals"
  | "applyStartAt"
  | "applyEndAt"
  | "location"
  | "sourceMissing"
> & { module?: string | null };

type YoungOrganizationReference = { sourceId: string; name: string | null };
type YoungSeriesEntry = Pick<
  YoungEventSummary,
  "youngId" | "name" | "startAt" | "endAt" | "location"
>;

export type YoungEventDetail = YoungEventSummary & {
  /** School sponsor (主办) and organizer (承办) memberships, keyed by source ID. */
  sponsors?: YoungOrganizationReference[];
  organizers?: YoungOrganizationReference[];
  seriesParent?: Pick<YoungSeriesEntry, "youngId" | "name"> | null;
  seriesSessions?: YoungSeriesEntry[];
  /** Sanitized upstream HTML with inline images pointed at our own proxy. */
  description: string | null;
  participationNotes: string | null;
  rawJson: Prisma.JsonValue;
};

export type YoungWebEventSummary = YoungEventSummary & {
  seriesName?: string | null;
  sessionCount?: number | null;
  noticeEndAt?: string | null;
};

export type YoungWebEventDetail = Omit<
  YoungEventDetail,
  "rawJson" | "seriesSessions"
> & {
  noticeEndAt: string | null;
  seriesSessions: (YoungSeriesEntry & YoungEventStatusFacts)[];
};

export type YoungEventListInput = PaginationInput & {
  /** Validated Web table presentation filters; public API inputs stay unchanged. */
  tableFilters?: Record<string, string>;
  tableStatusLabels?: Omit<YoungStatusFilter, "text">;
  activityView?: YoungEventsView;
  active?: boolean | null;
  dateUnknown?: boolean | null;
  category?: string | null;
  module?: string | null;
  activityLevel?: string | null;
  search?: string | null;
  organizerId?: string | string[] | null;
  organizationId?: string | null;
  dateFrom?: Date | string | null;
  dateTo?: Date | string | null;
  timeBasis?: YoungEventTimeBasis | null;
};

export type YoungEventPage = PaginatedResponse<YoungEventSummary> & {
  /** Missing starts are discoverable through the paginated dateUnknown filter. */
  unknownDateCount: number;
  source: YoungSourceFreshness;
};

type YoungEventWindow = {
  data: YoungWebEventSummary[];
  pagination: { page: number; pageSize: number; hasNextPage: boolean };
  source: YoungSourceFreshness;
};

export type {
  YoungOrganizerListInput,
  YoungOrganizerSummary,
} from "./young-organizer-service";
export {
  getYoungOrganizer,
  listYoungOrganizers,
} from "./young-organizer-service";

export const YOUNG_EVENT_SELECT = {
  youngId: true,
  name: true,
  category: true,
  department: true,
  organizer: true,
  organizerId: true,
  status: true,
  activityStatusCode: true,
  signupStatusCode: true,
  requiresSignup: true,
  categoryCode: true,
  moduleCode: true,
  formCode: true,
  activityLevelCode: true,
  departmentId: true,
  upstreamOrganizerIds: true,
  upstreamSponsorIds: true,
  tagIds: true,
  signupScopeCode: true,
  signupDepartmentIds: true,
  requiresSignupInfo: true,
  allowedAttachmentTypes: true,
  isOnline: true,
  onlineMeetingInfo: true,
  externalSponsor: true,
  location: true,
  imageUrl: true,
  hours: true,
  capacity: true,
  appliedCount: true,
  startAt: true,
  endAt: true,
  applyStartAt: true,
  applyEndAt: true,
  isActive: true,
  sourceMissing: true,
  lastSeenAt: true,
  createdAt: true,
  activityLevel: true,
  module: true,
  form: true,
  grades: true,
  sponsor: true,
  contactName: true,
  contactTel: true,
  duration: true,
  serviceHour: true,
  sumHours: true,
  sumPersons: true,
  partakeNum: true,
  favCount: true,
  limitNum: true,
  createdAtUpstream: true,
  auditedAt: true,
  updatedAtUpstream: true,
  places: true,
} satisfies Partial<Record<Prisma.YoungEventScalarFieldEnum, true>>;

export type YoungEventRecord = Prisma.YoungEventGetPayload<{
  select: typeof YOUNG_EVENT_SELECT;
}>;

const YOUNG_SOURCE_STALE_AFTER_MS = 36 * 60 * 60 * 1_000;

const selectOrganization = {
  orderBy: { organizationSourceId: "asc" },
  select: {
    role: true,
    organization: { select: { sourceId: true, name: true } },
  },
} as const;
const selectOrganizingUnit = {
  ...selectOrganization,
  where: { role: "organizing_unit" },
} as const;

const eventDetailSelect = {
  ...YOUNG_EVENT_SELECT,
  description: true,
  participationNotes: true,
} as const;
// Only these static Prisma selects supply column names, never request data.
function eventColumns(
  select: Partial<Record<Prisma.YoungEventScalarFieldEnum, true>>,
) {
  return projectionColumns("event", Object.keys(select));
}

export const YOUNG_EVENT_COLUMNS = eventColumns(YOUNG_EVENT_SELECT);
const eventDetailColumns = eventColumns(eventDetailSelect);

type YoungOrganizationMember = {
  role: string;
  organization: YoungOrganizationReference;
};

async function readYoungEventDetail(
  youngId: string,
  projection?: "page" | "web",
) {
  type DetailRow = Prisma.YoungEventGetPayload<{
    select: typeof eventDetailSelect;
  }> & {
    organizationMembers: YoungOrganizationMember[];
    seriesParent: Pick<YoungSeriesEntry, "youngId" | "name"> | null;
    seriesSessions: (Omit<YoungSeriesEntry, "startAt" | "endAt"> & {
      startAt: number | null;
      endAt: number | null;
      facts?: Omit<
        YoungEventStatusFacts,
        "startAt" | "endAt" | "applyStartAt" | "applyEndAt"
      > & {
        applyStartAt: number | null;
        applyEndAt: number | null;
        publicEndTime: string | null;
      };
    })[];
    seriesParentYoungId?: string | null;
    rawJson?: Prisma.JsonValue;
    publicEndTime?: string | null;
  };

  // Project only the fields needed for Web status labels. Keep the public
  // session shape and single detail query shared by the other readers.
  const columns =
    projection === "web"
      ? Prisma.sql`${eventDetailColumns}, event."seriesParentYoungId", event."rawJson" ->> 'publicEndTime' AS "publicEndTime"`
      : projection === "page"
        ? eventDetailColumns
        : Prisma.sql`${eventDetailColumns}, event."rawJson"`;
  const sessionFacts =
    projection === "web"
      ? Prisma.sql`,
    'facts', jsonb_build_object(
      'status', child.status,
      'activityStatusCode', child."activityStatusCode",
      'signupStatusCode', child."signupStatusCode",
      'isActive', child."isActive",
      'requiresSignup', child."requiresSignup",
      'sourceMissing', child."sourceMissing",
      'applyStartAt', (EXTRACT(EPOCH FROM child."applyStartAt") * 1000)::bigint,
      'applyEndAt', (EXTRACT(EPOCH FROM child."applyEndAt") * 1000)::bigint,
      'publicEndTime', child."rawJson" ->> 'publicEndTime'
    )`
      : Prisma.empty;
  // Epoch milliseconds preserve Prisma's UTC interpretation of child timestamps.
  const [record] = await prisma.$queryRaw<DetailRow[]>`
    SELECT ${columns},
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'role', member.role,
            'organization', jsonb_build_object(
              'sourceId', organization."sourceId",
              'name', organization.name
            )
          )
          ORDER BY member."organizationSourceId"
        )
        FROM "YoungEventOrganizationMember" member
        JOIN "YoungOrganization" organization
          ON organization."sourceId" = member."organizationSourceId"
        WHERE member."eventId" = event.id
      ), '[]'::jsonb) AS "organizationMembers",
      CASE WHEN parent."youngId" IS NOT NULL THEN jsonb_build_object(
        'youngId', parent."youngId", 'name', parent.name
      ) END AS "seriesParent",
      CASE WHEN event."categoryCode" = '1' THEN COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'youngId', child."youngId",
            'name', child.name,
            'startAt', (EXTRACT(EPOCH FROM child."startAt") * 1000)::bigint,
            'endAt', (EXTRACT(EPOCH FROM child."endAt") * 1000)::bigint,
            'location', child.location ${sessionFacts}
          )
          ORDER BY child."startAt" ASC NULLS LAST, child."youngId" ASC
        )
        FROM "YoungEvent" child
        WHERE child."seriesParentYoungId" = event."youngId"
      ), '[]'::jsonb) ELSE '[]'::jsonb END AS "seriesSessions"
    FROM "YoungEvent" event
    LEFT JOIN "YoungEvent" parent
      ON parent."youngId" = NULLIF(event."seriesParentYoungId", '')
      AND parent."categoryCode" = '1'
    WHERE event."youngId" = ${youngId}
  `;
  return record ?? null;
}

function withYoungOrganizingUnit(
  record: YoungEventRecord,
  members: YoungOrganizationMember[],
): YoungEventSummary {
  const organizingUnit =
    members.find(({ role }) => role === "organizing_unit")?.organization ??
    (record.departmentId
      ? { sourceId: record.departmentId, name: record.department }
      : undefined);
  return {
    ...toYoungEventSummary(record),
    ...(organizingUnit ? { organizingUnit } : {}),
  };
}

function toYoungWebEventSummary(
  record: YoungEventRecord & { seriesParentYoungId?: string | null },
  members: YoungOrganizationMember[],
) {
  const summary = withYoungOrganizingUnit(record, members);
  summary.category = youngWebCategory(record);
  if (summary.organizingUnit) {
    summary.departmentId = summary.organizingUnit.sourceId;
    summary.department = summary.organizingUnit.name;
  }
  return summary;
}

function organizationsInRole(
  members: YoungOrganizationMember[],
  role: "organizer" | "sponsor",
  departmentNames?: Map<string, string>,
) {
  return members
    .filter((member) => member.role === role)
    .map(({ organization }) => ({
      ...organization,
      name:
        organization.name ??
        departmentNames?.get(organization.sourceId) ??
        null,
    }));
}

function toShanghaiIso(date: Date | null | undefined): string | null {
  return date == null ? null : formatShanghaiTimestamp(date);
}

function fromEpoch(value: number | null) {
  return value == null ? null : toShanghaiIso(new Date(value));
}

/** The places column is upstream-shaped JSON, so narrow it before exposing it. */
function toYoungEventPlaces(
  value: Prisma.JsonValue | null,
): YoungEventPlace[] | null {
  if (!Array.isArray(value)) return null;
  const places: YoungEventPlace[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const place = {
      placeInfo: typeof item.placeInfo === "string" ? item.placeInfo : null,
      placeSt: typeof item.placeSt === "string" ? item.placeSt : null,
      placeEt: typeof item.placeEt === "string" ? item.placeEt : null,
    };
    if (place.placeInfo == null && place.placeSt == null) continue;
    places.push(place);
  }
  return places.length > 0 ? places : null;
}

export function toYoungEventSummary(record: YoungEventRecord) {
  const startAt = toShanghaiIso(record.startAt);
  const endAt = toShanghaiIso(record.endAt);
  return {
    youngId: record.youngId,
    name: record.name,
    category: record.category,
    department: record.department,
    organizer: record.organizer,
    organizerId: record.organizerId,
    status: record.status,
    activityStatusCode: record.activityStatusCode,
    signupStatusCode: record.signupStatusCode,
    requiresSignup: record.requiresSignup,
    categoryCode: record.categoryCode,
    moduleCode: record.moduleCode,
    formCode: record.formCode,
    activityLevelCode: record.activityLevelCode,
    departmentId: record.departmentId,
    upstreamOrganizerIds: record.upstreamOrganizerIds,
    upstreamSponsorIds: record.upstreamSponsorIds,
    tagIds: record.tagIds,
    signupScopeCode: record.signupScopeCode,
    signupDepartmentIds: record.signupDepartmentIds,
    requiresSignupInfo: record.requiresSignupInfo,
    allowedAttachmentTypes: record.allowedAttachmentTypes,
    isOnline: record.isOnline,
    onlineMeetingInfo: record.onlineMeetingInfo,
    externalSponsor: record.externalSponsor,
    location: record.location,
    imageUrl: record.imageUrl ? youngEventImageUrl(record.imageUrl) : null,
    hours: record.hours,
    capacity: record.capacity,
    appliedCount: record.appliedCount,
    startAt,
    endAt,
    conflictIntervals: youngEventConflictIntervals({
      startAt,
      endAt,
      categoryCode: record.categoryCode,
      formCode: record.formCode,
      places: record.places,
    }),
    applyStartAt: toShanghaiIso(record.applyStartAt),
    applyEndAt: toShanghaiIso(record.applyEndAt),
    isActive: record.isActive,
    sourceMissing: record.sourceMissing,
    lastSeenAt: toShanghaiIso(record.lastSeenAt),
    createdAt: toShanghaiIso(record.createdAt),
    activityLevel: record.activityLevel,
    module: youngModuleLabel(record.moduleCode, record.module),
    form: record.form,
    grades: record.grades,
    sponsor: record.sponsor,
    contactName: record.contactName,
    contactTel: record.contactTel,
    duration: record.duration,
    serviceHour: record.serviceHour,
    sumHours: record.sumHours,
    sumPersons: record.sumPersons,
    partakeNum: record.partakeNum,
    favCount: record.favCount,
    limitNum: record.limitNum,
    createdAtUpstream: toShanghaiIso(record.createdAtUpstream),
    auditedAt: toShanghaiIso(record.auditedAt),
    updatedAtUpstream: toShanghaiIso(record.updatedAtUpstream),
    places: toYoungEventPlaces(record.places),
  } satisfies YoungEventSummary;
}

export async function getYoungSourceFreshness(): Promise<YoungSourceFreshness> {
  const syncedAt = await cachedYoungMetadata(
    "catalog:young-source",
    "global",
    readYoungSyncedAt,
  );
  if (syncedAt == null) return { status: "unknown", lastSyncedAt: null };
  const lastSyncedAt = toShanghaiIso(new Date(syncedAt));
  return {
    status:
      Date.now() - syncedAt <= YOUNG_SOURCE_STALE_AFTER_MS ? "fresh" : "stale",
    lastSyncedAt,
  };
}

async function readYoungEventRows(
  db: Prisma.TransactionClient,
  query: ReturnType<typeof buildYoungEventListQuery>,
  webList: boolean,
  skip: number,
  take: number,
  status?: YoungStatusFilter,
  now = Date.now(),
) {
  const { dateOrderBy } = query;
  const select = {
    ...YOUNG_EVENT_SELECT,
    seriesParentYoungId: webList,
    organizationMembers: webList
      ? {
          ...selectOrganization,
          where: { role: { in: ["organizing_unit", "organizer"] } },
        }
      : selectOrganizingUnit,
  };
  const read = (
    filter: Prisma.YoungEventWhereInput,
    offset: number,
    limit: number,
  ) =>
    db.youngEvent.findMany({
      where: filter,
      select,
      orderBy: dateOrderBy,
      skip: offset,
      take: limit,
    });

  if (status || (query.activityView && query.activityView !== "series")) {
    const ids = await readYoungFilteredPage(db, query, status, skip, take, now);
    if (!ids.length) return [];
    const rows = await read({ youngId: { in: ids } }, 0, ids.length);
    const byId = new Map(rows.map((row) => [row.youngId, row]));
    return ids.map((id) => byId.get(id)).filter((row) => row !== undefined);
  }
  return readRankedEvents(db, query, skip, take, read);
}

async function readRankedEvents<T>(
  db: Prisma.TransactionClient,
  { where, preferred }: ReturnType<typeof buildYoungEventListQuery>,
  skip: number,
  take: number,
  read: (
    where: Prisma.YoungEventWhereInput,
    skip: number,
    take: number,
  ) => Promise<T[]>,
) {
  if (!preferred) return read(where, skip, take);
  // The page may straddle the end of the exact-name group. We only need
  // its size when the page starts entirely inside the second group.
  const first = await read(preferred, skip, take);
  if (first.length === take) return first;
  const remainingSkip =
    skip && !first.length
      ? skip - (await db.youngEvent.count({ where: preferred }))
      : 0;
  const rest = await read(
    { AND: [where, { NOT: preferred }] },
    remainingSkip,
    take - first.length,
  );
  return [...first, ...rest];
}

/** The web directory needs ordered windows before combining sources. */
export function youngDirectoryReader(
  db: Prisma.TransactionClient,
  input: YoungEventListInput,
  now: Date,
) {
  const query = buildYoungEventListQuery(input, now);
  const order = input.tableFilters?.order;
  const text = input.tableFilters?.status?.trim() ?? "";
  const status =
    input.tableStatusLabels && (text || order === "closing" || order === "soon")
      ? { ...input.tableStatusLabels, order, text }
      : undefined;
  return async (skip: number, take: number, hydrate: boolean) => {
    const records = await readYoungEventRows(
      db,
      query,
      true,
      skip,
      take,
      status,
      +now,
    );
    if (!records.length) return [];

    const [context, preferred] = await Promise.all([
      hydrate ? readWebEventContext(db, records) : null,
      query.preferred
        ? db.youngEvent.findMany({
            where: {
              AND: [
                query.preferred,
                { youngId: { in: records.map((row) => row.youngId) } },
              ],
            },
            select: { youngId: true },
          })
        : [],
    ]);
    const preferredIds = new Set(preferred.map((r) => r.youngId));
    return records.map((record) => {
      const members = record.organizationMembers ?? [];
      return {
        preferred: preferredIds.has(record.youngId),
        row: {
          ...toYoungWebEventSummary(record, members),
          ...context?.get(record.youngId),
          organizers: organizationsInRole(members, "organizer"),
        },
      };
    });
  };
}

/** Same predicates and phrase priority as the directory, without totals,
 * contact details, registration forms or the rest of the full list row. */
export function searchYoungEventHeadlines(search: string, limit: number) {
  const query = buildYoungEventListQuery({ search });
  return cachedCatalogRuntimeData(
    "catalog:young-events-list",
    JSON.stringify({ shape: "search-v1", search, limit }),
    getCanonicalOrigin(),
    () =>
      readYoungSearch(query.searching, async (db) => {
        const rows = await readRankedEvents(
          db,
          query,
          0,
          limit,
          (where, skip, take) =>
            db.youngEvent.findMany({
              where,
              skip,
              take,
              orderBy: query.dateOrderBy,
              select: { ...youngStatusSelect, name: true, location: true },
            }),
        );
        return withYoungStatusFacts(db, rows);
      }),
  );
}

export function listYoungEvents(
  input?: YoungEventListInput,
): Promise<YoungEventPage>;
export function listYoungEvents(
  input: YoungEventListInput,
  mode: "window",
): Promise<YoungEventWindow>;
export async function listYoungEvents(
  input: YoungEventListInput = {},
  mode?: "window",
): Promise<YoungEventPage | YoungEventWindow> {
  const { page, pageSize, skip } = normalizePagination(input);
  const query = buildYoungEventListQuery(input);
  const { where, unknownWhere, dateOrderBy, hasRange, preferred, searching } =
    query;
  const webList = mode === "window" && input.tableFilters != null;
  const order = input.tableFilters?.order;
  const status =
    webList &&
    (input.tableFilters?.status || order === "closing" || order === "soon") &&
    input.tableStatusLabels
      ? {
          ...input.tableStatusLabels,
          order,
          text: input.tableFilters?.status?.trim() ?? "",
        }
      : undefined;

  const needsSnapshot = searching || Boolean(status || query.activityView);
  const [result, source] = await Promise.all([
    cachedCatalogRuntimeData(
      "catalog:young-events-list",
      JSON.stringify({
        shape: webList
          ? "web-window-v6"
          : mode === "window"
            ? "summary-window-v5"
            : "summary-v4",
        webList,
        activityView: query.activityView,
        status: status ? [status.locale, status.text, status.order] : undefined,
        preferred,
        where,
        unknownWhere,
        dateOrderBy,
        page,
        pageSize,
      }),
      getCanonicalOrigin(),
      () =>
        readYoungSearch(needsSnapshot, async (db) => {
          if (mode === "window") {
            const records = await readYoungEventRows(
              db,
              query,
              webList,
              skip,
              pageSize + 1,
              status,
            );
            const visible = records.slice(0, pageSize);
            const context = webList
              ? await readWebEventContext(db, visible)
              : null;
            return {
              data: visible.map((record) => {
                const members = record.organizationMembers ?? [];
                return webList
                  ? {
                      ...toYoungWebEventSummary(record, members),
                      ...context?.get(record.youngId),
                      organizers: organizationsInRole(members, "organizer"),
                    }
                  : withYoungOrganizingUnit(record, members);
              }),
              pagination: {
                page,
                pageSize,
                hasNextPage: records.length > pageSize,
              },
            };
          }
          const [records, totalIfKnown, unknownDateCount] = await Promise.all([
            readYoungEventRows(db, query, false, skip, pageSize),
            searching ? undefined : db.youngEvent.count({ where }),
            hasRange ? db.youngEvent.count({ where: unknownWhere }) : 0,
          ]);
          // Avoid running the same search a second time on a short page.
          const reachesEnd =
            records.length < pageSize && (skip === 0 || records.length > 0);
          const total =
            totalIfKnown ??
            (reachesEnd
              ? skip + records.length
              : await db.youngEvent.count({ where }));
          return {
            ...buildPaginatedResponse(
              records.map((record) =>
                withYoungOrganizingUnit(
                  record,
                  record.organizationMembers ?? [],
                ),
              ),
              page,
              pageSize,
              total,
            ),
            unknownDateCount,
          };
        }),
    ),
    getYoungSourceFreshness(),
  ]);
  return { ...result, source };
}

type YoungCalendarInput = Pick<
  YoungEventListInput,
  | "active"
  | "category"
  | "module"
  | "activityLevel"
  | "search"
  | "organizerId"
  | "organizationId"
  | "timeBasis"
> & {
  dateFrom: Date | string;
  dateTo: Date | string;
};

/** Read the complete visible range without repeating aggregates for each list page. */
export async function listYoungCalendarEvents(
  input: YoungCalendarInput,
): Promise<{
  data: YoungCalendarEvent[];
  source: YoungSourceFreshness;
}> {
  const query = buildYoungEventListQuery(input);
  const { where, dateOrderBy } = query;
  const [data, source] = await Promise.all([
    cachedCatalogRuntimeData(
      "catalog:young-events-list",
      JSON.stringify({
        shape: "calendar-v5",
        where,
        dateOrderBy,
      }),
      getCanonicalOrigin(),
      () => readYoungCalendarFacts(query),
    ),
    getYoungSourceFreshness(),
  ]);
  return { data, source };
}

export function getYoungEvent(
  youngId: string,
): Promise<YoungEventDetail | null>;
export function getYoungEvent(
  youngId: string,
  projection: "web",
): Promise<YoungWebEventDetail | null>;
export function getYoungEvent(
  youngId: string,
  projection: "page",
): Promise<Omit<YoungEventDetail, "rawJson"> | null>;
export async function getYoungEvent(
  youngId: string,
  projection?: "page" | "web",
): Promise<YoungEventDetail | Omit<YoungEventDetail, "rawJson"> | null> {
  const includeRawJson = projection == null;
  return cachedCatalogRuntimeData(
    "catalog:young-event-detail",
    JSON.stringify({
      shape:
        projection === "web"
          ? "web-v7"
          : includeRawJson
            ? "summary-v5"
            : "page-v4",
      youngId,
    }),
    getCanonicalOrigin(),
    async () => {
      const record = await runCloudflareTraceSpan(
        "catalog.detail.young_event.query",
        {},
        () => readYoungEventDetail(youngId, projection),
      );
      if (record == null) return null;
      const { renderYoungEventHtml } = await import("./young-event-html");
      const {
        rawJson,
        publicEndTime,
        description,
        participationNotes,
        organizationMembers,
        seriesParent,
        seriesSessions,
        ...summaryRecord
      } = record;
      const members = organizationMembers ?? [];
      // Older databases and activity fixtures can still have the source
      // department columns without a migrated organizing-unit relation.
      const departmentNames = members.some(
        ({ role }) => role === "organizing_unit",
      )
        ? undefined
        : await readYoungDepartmentNames([
            ...new Set(
              members.flatMap(({ organization }) =>
                organization.name == null ? [organization.sourceId] : [],
              ),
            ),
          ]);
      return {
        ...(projection === "web"
          ? toYoungWebEventSummary(summaryRecord, members)
          : withYoungOrganizingUnit(summaryRecord, members)),
        seriesParent: seriesParent
          ? { youngId: seriesParent.youngId, name: seriesParent.name }
          : null,
        seriesSessions: seriesSessions.map(
          ({ youngId, name, startAt, endAt, location, facts }) => ({
            youngId,
            name,
            startAt: fromEpoch(startAt),
            endAt: fromEpoch(endAt),
            location,
            ...(facts && {
              status: facts.status,
              activityStatusCode: facts.activityStatusCode,
              signupStatusCode: facts.signupStatusCode,
              requiresSignup: facts.requiresSignup,
              isActive: facts.isActive,
              sourceMissing: facts.sourceMissing,
              applyStartAt: fromEpoch(facts.applyStartAt),
              applyEndAt: fromEpoch(facts.applyEndAt),
              noticeEndAt: noticeDeadline(facts.publicEndTime),
            }),
          }),
        ),
        sponsors: organizationsInRole(members, "sponsor", departmentNames),
        organizers: organizationsInRole(members, "organizer", departmentNames),
        // The column holds the upstream HTML verbatim; sanitizing and image
        // rewriting belong here, at the edge every interface shares.
        description:
          description == null ? null : renderYoungEventHtml(description),
        participationNotes:
          participationNotes == null
            ? null
            : renderYoungEventHtml(participationNotes),
        ...(projection === "web"
          ? { noticeEndAt: noticeDeadline(publicEndTime) }
          : {}),
        ...(includeRawJson ? { rawJson: rawJson ?? null } : {}),
      };
    },
    {
      cacheInKv: projection !== "web",
      shouldCacheResult: (result) => result != null,
    },
  );
}

export function getYoungEventWithSource(
  youngId: string,
  surface: "rest" | "graphql" | "mcp",
): Promise<YoungEventDetail | null> {
  return runCloudflareTraceSpan(
    "catalog.detail.young_event.compatibility",
    { "catalog.detail.interface": surface },
    async (span) => {
      const event = await getYoungEvent(youngId);
      span?.setAttribute("catalog.detail.found", event != null);
      return event;
    },
  );
}

export async function listYoungEventCategories(): Promise<string[]> {
  return cachedYoungMetadata(
    "catalog:young-event-categories",
    "all",
    async () => {
      const rows = await prisma.youngEvent.groupBy({
        by: ["category"],
        where: { category: { not: null } },
        orderBy: { category: "asc" },
      });
      return rows
        .map((row) => row.category)
        .filter((category): category is string => category != null);
    },
  );
}
