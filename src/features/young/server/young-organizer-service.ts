import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginationInput,
} from "@/lib/pagination";
import { getCanonicalOrigin } from "@/lib/site-url";
import { matchTableFilter } from "@/lib/table-filters";
import {
  youngOrganizationFilter,
  youngOrganizationSourceId,
} from "../lib/young-organization-filter";
import { youngOrganizerNumberFields } from "../lib/young-table-filters";
import { cachedYoungMetadata } from "./young-metadata-cache";
import {
  schoolMembershipsSql,
  youngDepartmentFallbackSql,
} from "./young-organization-query";

export type YoungOrganizerSummary = {
  id: string;
  sourceId?: string;
  name: string;
  normalizedName: string;
  totalCount: number;
  activeCount: number;
  upcomingCount: number;
  historyCount: number;
};
export type YoungOrganizerListInput = PaginationInput & {
  tableFilters?: Record<string, string>;
  search?: string | null;
  /** Web browse ordering; API clients retain alphabetical order. */
  activeFirst?: boolean;
  scope?: "school" | null;
};
type YoungDirectoryRow = Omit<
  YoungOrganizerSummary,
  "normalizedName" | "sourceId"
> & {
  school: boolean;
};
type OrganizerIdentity = Pick<
  YoungOrganizerSummary,
  "id" | "name" | "normalizedName"
>;
const selectOrganizer = { id: true, name: true, normalizedName: true } as const;

async function withEventCounts(
  organizers: OrganizerIdentity[],
): Promise<YoungOrganizerSummary[]> {
  if (organizers.length === 0) return [];
  const ids = organizers.map((organizer) => organizer.id);
  const now = new Date();
  const count = async (filter: Prisma.YoungEventWhereInput) => {
    const rows = await prisma.youngEvent.groupBy({
      by: ["organizerId"],
      where: { AND: [{ organizerId: { in: ids } }, filter] },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.organizerId, row._count._all]));
  };
  // These are independent facts, not partitions: an upcoming activity can also
  // be in the signup list. Missing times never imply historical activity.
  const [staticCounts, upcoming, history] = await Promise.all([
    cachedCatalogRuntimeData(
      "catalog:young-organizer-counts",
      JSON.stringify(ids),
      getCanonicalOrigin(),
      async () => {
        const [total, active] = await Promise.all([
          count({}),
          count({ isActive: true }),
        ]);
        return {
          total: Object.fromEntries(total),
          active: Object.fromEntries(active),
        };
      },
    ),
    count({ startAt: { gte: now } }),
    count({ endAt: { lte: now } }),
  ]);
  return organizers.map((organizer) => ({
    ...organizer,
    totalCount: staticCounts.total[organizer.id] ?? 0,
    activeCount: staticCounts.active[organizer.id] ?? 0,
    upcomingCount: upcoming.get(organizer.id) ?? 0,
    historyCount: history.get(organizer.id) ?? 0,
  }));
}

export async function listYoungOrganizers(input: YoungOrganizerListInput = {}) {
  if (input.scope === "school") {
    const rows = await readYoungDirectoryRows({ schoolOnly: true });
    return paginateDirectory(rows, input);
  }
  const { page, pageSize, skip } = normalizePagination(input);
  const search = input.search?.trim();
  const where: Prisma.YoungOrganizerWhereInput = search
    ? { name: { contains: search, mode: "insensitive" } }
    : {};
  const orderBy = [{ name: "asc" as const }, { id: "asc" as const }];
  if (youngOrganizerNumberFields.some((name) => input.tableFilters?.[name])) {
    const identities = await cachedCatalogRuntimeData(
      "catalog:young-organizers-list",
      JSON.stringify({ where, shape: "all-identities" }),
      getCanonicalOrigin(),
      () =>
        prisma.youngOrganizer.findMany({
          where,
          select: selectOrganizer,
          orderBy,
        }),
    );
    const matching = (await withEventCounts(identities)).filter((organizer) =>
      youngOrganizerNumberFields.every((name) =>
        matchTableFilter(
          organizer[name],
          { name, label: name, type: "number" },
          input.tableFilters ?? {},
        ),
      ),
    );
    if (input.activeFirst)
      matching.sort(
        (a, b) => Number(b.activeCount > 0) - Number(a.activeCount > 0),
      );
    return buildPaginatedResponse(
      matching.slice(skip, skip + pageSize),
      page,
      pageSize,
      matching.length,
    );
  }
  const { total, organizers } = await cachedCatalogRuntimeData(
    "catalog:young-organizers-list",
    JSON.stringify({
      where,
      page,
      pageSize,
      activeFirst: Boolean(input.activeFirst),
    }),
    getCanonicalOrigin(),
    async () => {
      let total: number;
      let organizers: OrganizerIdentity[];
      if (input.activeFirst) {
        const activeWhere = {
          AND: [where, { events: { some: { isActive: true } } }],
        };
        const counts = await Promise.all([
          prisma.youngOrganizer.count({ where }),
          prisma.youngOrganizer.count({ where: activeWhere }),
        ]);
        total = counts[0];
        const activeCount = counts[1];
        const activeTake = Math.max(0, Math.min(pageSize, activeCount - skip));
        const [active, remaining] = await Promise.all([
          activeTake
            ? prisma.youngOrganizer.findMany({
                where: activeWhere,
                select: selectOrganizer,
                orderBy,
                skip,
                take: activeTake,
              })
            : [],
          activeTake < pageSize
            ? prisma.youngOrganizer.findMany({
                where: {
                  AND: [where, { events: { none: { isActive: true } } }],
                },
                select: selectOrganizer,
                orderBy,
                skip: Math.max(0, skip - activeCount),
                take: pageSize - activeTake,
              })
            : [],
        ]);
        organizers = [...active, ...remaining];
      } else {
        [total, organizers] = await Promise.all([
          prisma.youngOrganizer.count({ where }),
          prisma.youngOrganizer.findMany({
            where,
            select: selectOrganizer,
            orderBy,
            skip,
            take: pageSize,
          }),
        ]);
      }
      return { total, organizers };
    },
  );
  return buildPaginatedResponse(
    await withEventCounts(organizers),
    page,
    pageSize,
    total,
  );
}

export async function getYoungOrganizer(id: string) {
  const sourceId = youngOrganizationSourceId(id);
  if (sourceId != null) return getYoungSchoolOrganizer(sourceId);
  const organizer = await cachedCatalogRuntimeData(
    "catalog:young-organizer-detail",
    id,
    getCanonicalOrigin(),
    () =>
      prisma.youngOrganizer.findUnique({
        where: { id },
        select: selectOrganizer,
      }),
    { shouldCacheResult: (result) => result != null },
  );
  if (!organizer) return getYoungSchoolOrganizer(id);
  return (await withEventCounts([organizer]))[0];
}

async function getYoungSchoolOrganizer(sourceId: string) {
  if (!sourceId) return null;
  const [row] = await readYoungDirectoryRows({ sourceId, schoolOnly: true });
  return row ? toDirectoryOrganizer(row) : null;
}

function youngDepartmentNamesQuery(sourceIds?: string[]) {
  const filter = sourceIds
    ? Prisma.sql`AND "departmentId" IN (${Prisma.join(sourceIds)})`
    : Prisma.empty;
  return Prisma.sql`
    SELECT DISTINCT ON ("departmentId") "departmentId" AS "sourceId", department AS name
    FROM "YoungEvent" e
    WHERE ${youngDepartmentFallbackSql} AND NULLIF(btrim(department), '') IS NOT NULL
      ${filter}
    ORDER BY "departmentId", "lastSeenAt" DESC NULLS LAST, id
  `;
}

export async function readYoungDepartmentNames(sourceIds: string[]) {
  if (!sourceIds.length) return new Map<string, string>();
  const rows = await prisma.$queryRaw<{ sourceId: string; name: string }[]>(
    youngDepartmentNamesQuery(sourceIds),
  );
  return new Map(rows.map(({ sourceId, name }) => [sourceId, name]));
}

/** Read each activity/organization pair once even when several roles overlap. */
function readYoungDirectoryRows({
  sourceId,
  schoolOnly = false,
}: {
  sourceId?: string;
  schoolOnly?: boolean;
} = {}) {
  const now = new Date();
  const filter = sourceId
    ? Prisma.sql`WHERE "sourceId" = ${sourceId}`
    : Prisma.empty;
  const legacyMemberships = schoolOnly
    ? Prisma.empty
    : Prisma.sql`
      UNION ALL
      SELECT false AS school, o.id, o.name, e."isActive", e."startAt", e."endAt"
      FROM "YoungOrganizer" o
      JOIN "YoungEvent" e ON e."organizerId" = o.id
      -- An unassigned activity makes its legacy target visible. Count the
      -- entire target so this row agrees with its detail and signup links.
      WHERE EXISTS (
        SELECT 1 FROM "YoungEvent" unassigned
        WHERE unassigned."organizerId" = o.id AND NOT EXISTS (
          SELECT 1 FROM school_memberships m WHERE m."eventId" = unassigned.id
        )
      )
    `;
  return prisma.$queryRaw<YoungDirectoryRow[]>`
    WITH school_memberships AS (
      SELECT DISTINCT "eventId", "sourceId" AS id
      FROM (${schoolMembershipsSql}) AS membership
      ${filter}
    ), department_names AS (
      ${youngDepartmentNamesQuery(sourceId ? [sourceId] : undefined)}
    ), memberships AS (
      SELECT true AS school, m.id, COALESCE(o.name, d.name, m.id) AS name,
             e."isActive", e."startAt", e."endAt"
      FROM school_memberships m
      JOIN "YoungEvent" e ON e.id = m."eventId"
      LEFT JOIN "YoungOrganization" o ON o."sourceId" = m.id
      LEFT JOIN department_names d ON d."sourceId" = m.id
      ${legacyMemberships}
    )
    SELECT school, id, name,
           count(*)::int AS "totalCount",
           count(*) FILTER (WHERE "isActive")::int AS "activeCount",
           count(*) FILTER (WHERE "startAt" >= ${now}::timestamp)::int AS "upcomingCount",
           count(*) FILTER (WHERE "endAt" <= ${now}::timestamp)::int AS "historyCount"
    FROM memberships
    GROUP BY school, id, name
  `;
}

// Name lookup and the activity filters only need import facts. Never cache
// upcoming/history counts here, since both depend on the request clock.
function organizerIndex() {
  return cachedYoungMetadata(
    "catalog:young-organizer-options",
    "web-directory-v3",
    async () => {
      const rows = await readYoungDirectoryRows();
      return rows.map(({ school, id, name, activeCount }) => ({
        sourceId: school ? id : null,
        id: school ? youngOrganizationFilter(id) : id,
        name,
        activeCount,
      }));
    },
  );
}

export async function listYoungOrganizerOptions() {
  const rows = await organizerIndex();
  const nameCounts = new Map<string, number>();
  for (const { sourceId, name } of rows) {
    if (sourceId) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }
  return rows
    .map(({ sourceId, id, name }) => ({
      id,
      name:
        sourceId && (nameCounts.get(name) ?? 0) > 1
          ? `${name} (${sourceId})`
          : name,
    }))
    .sort(compareNames);
}

type OrganizerMatch = Pick<
  YoungOrganizerSummary,
  "id" | "name" | "activeCount"
>;

function compareNames(
  a: Pick<OrganizerMatch, "id" | "name">,
  b: Pick<OrganizerMatch, "id" | "name">,
) {
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

function compareActiveFirst(a: OrganizerMatch, b: OrganizerMatch) {
  return (
    Number(b.activeCount > 0) - Number(a.activeCount > 0) || compareNames(a, b)
  );
}

function matchingOrganizerName(search?: string | null) {
  const text = search?.trim().toLowerCase();
  return (row: { name: string }) =>
    !text || row.name.toLowerCase().includes(text);
}

export async function searchYoungOrganizerNames(
  search: string,
  limit: number,
): Promise<OrganizerMatch[]> {
  const rows = await organizerIndex();
  if (!rows.some((row) => row.sourceId)) {
    return (
      await listYoungOrganizers({ search, activeFirst: true, pageSize: limit })
    ).data;
  }
  return rows
    .filter(matchingOrganizerName(search))
    .sort(compareActiveFirst)
    .slice(0, limit);
}

export async function listYoungWebOrganizers(input: YoungOrganizerListInput) {
  const rows = await readYoungDirectoryRows();
  if (!rows.some((row) => row.school)) return listYoungOrganizers(input);
  return paginateDirectory(rows, input);
}

function toDirectoryOrganizer({
  school,
  ...row
}: YoungDirectoryRow): YoungOrganizerSummary {
  return {
    ...row,
    ...(school
      ? { id: youngOrganizationFilter(row.id), sourceId: row.id }
      : {}),
    normalizedName: row.name.toLowerCase(),
  };
}

function paginateDirectory(
  rows: YoungDirectoryRow[],
  input: YoungOrganizerListInput,
) {
  const values = input.tableFilters ?? {};
  const matches = matchingOrganizerName(input.search);
  const { page, pageSize, skip } = normalizePagination(input);
  const matching = rows
    .filter(
      (row) =>
        matches(row) &&
        youngOrganizerNumberFields.every((name) =>
          matchTableFilter(
            row[name],
            { name, label: name, type: "number" },
            values,
          ),
        ),
    )
    .map(toDirectoryOrganizer)
    .sort(input.activeFirst ? compareActiveFirst : compareNames);
  return buildPaginatedResponse(
    matching.slice(skip, skip + pageSize),
    page,
    pageSize,
    matching.length,
  );
}
