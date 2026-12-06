import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginationInput,
} from "@/lib/pagination";
import { getCanonicalOrigin } from "@/lib/site-url";
import { matchTableFilter } from "@/lib/table-filters";
import { youngOrganizationFilter } from "../lib/young-organization-filter";
import { youngOrganizerNumberFields } from "../lib/young-table-filters";

export type YoungOrganizerSummary = {
  id: string;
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
};
type YoungDirectoryRow = Omit<YoungOrganizerSummary, "normalizedName"> & {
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
  if (!organizer) return null;
  return (await withEventCounts([organizer]))[0];
}

/** Filter controls need identities only, without loading activity histories. */
export function listYoungOrganizerOptions() {
  return cachedCatalogRuntimeData(
    "catalog:young-organizer-options",
    "web-membership",
    getCanonicalOrigin(),
    async () => {
      const [organizations, legacy] = await Promise.all([
        prisma.youngOrganization.findMany({
          where: { members: { some: { role: "organizer" } } },
          select: { sourceId: true, name: true },
        }),
        prisma.youngOrganizer.findMany({
          where: {
            events: {
              some: { organizationMembers: { none: { role: "organizer" } } },
            },
          },
          select: { id: true, name: true },
        }),
      ]);
      const nameCounts = new Map<string, number>();
      for (const { name } of organizations) {
        if (name) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
      }
      return [
        ...organizations.map(({ sourceId, name }) => ({
          id: youngOrganizationFilter(sourceId),
          name:
            name == null
              ? sourceId
              : nameCounts.get(name) === 1
                ? name
                : `${name} (${sourceId})`,
        })),
        ...legacy,
      ].sort(
        (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
      );
    },
  );
}

export async function listYoungWebOrganizers(input: YoungOrganizerListInput) {
  const now = new Date();
  const rows = await prisma.$queryRaw<YoungDirectoryRow[]>`
    WITH memberships AS (
      SELECT true AS school, o."sourceId" AS id, COALESCE(o.name, o."sourceId") AS name,
             e."isActive", e."startAt", e."endAt"
      FROM "YoungEventOrganizationMember" m
      JOIN "YoungOrganization" o ON o."sourceId" = m."organizationSourceId"
      JOIN "YoungEvent" e ON e.id = m."eventId"
      WHERE m.role = 'organizer'
      UNION ALL
      SELECT false AS school, o.id, o.name, e."isActive", e."startAt", e."endAt"
      FROM "YoungOrganizer" o
      JOIN "YoungEvent" e ON e."organizerId" = o.id
      WHERE NOT EXISTS (
        SELECT 1 FROM "YoungEventOrganizationMember" m
        WHERE m."eventId" = e.id AND m.role = 'organizer'
      )
    )
    SELECT school, id, name,
           count(*)::int AS "totalCount",
           count(*) FILTER (WHERE "isActive")::int AS "activeCount",
           count(*) FILTER (WHERE "startAt" >= ${now}::timestamp)::int AS "upcomingCount",
           count(*) FILTER (WHERE "endAt" <= ${now}::timestamp)::int AS "historyCount"
    FROM memberships
    GROUP BY school, id, name
  `;
  if (!rows.some((row) => row.school)) return listYoungOrganizers(input);

  const values = input.tableFilters ?? {};
  const search = input.search?.trim().toLowerCase();
  const { page, pageSize, skip } = normalizePagination(input);
  const matching = rows
    .filter(
      (row) =>
        (!search || row.name.toLowerCase().includes(search)) &&
        youngOrganizerNumberFields.every((name) =>
          matchTableFilter(
            row[name],
            { name, label: name, type: "number" },
            values,
          ),
        ),
    )
    .map(({ school, ...row }) => ({
      ...row,
      id: school ? youngOrganizationFilter(row.id) : row.id,
      normalizedName: row.name.toLowerCase(),
    }))
    .sort(
      (a, b) =>
        Number(b.activeCount > 0) - Number(a.activeCount > 0) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
  return buildPaginatedResponse(
    matching.slice(skip, skip + pageSize),
    page,
    pageSize,
    matching.length,
  );
}
