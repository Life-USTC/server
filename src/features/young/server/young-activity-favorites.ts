import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import { schoolOrganizationWhere } from "./young-organization-query";
import { readYoungOrganizerFavorites } from "./young-subscription-service";

export async function listYoungActivityFavorites(
  userId: string,
  eventPage: number,
  organizerPage: number,
) {
  const { page, pageSize, skip } = normalizePagination({ page: eventPage });
  return withUserDbContext(userId, async (tx) => {
    const favorites = await readYoungOrganizerFavorites(tx, userId);
    const legacyFavorites = new Map(
      favorites
        .filter((row) => row.sourceId == null)
        .map((row) => [row.organizerId, row]),
    );
    const schoolFavorites = new Map(
      favorites.flatMap((row) =>
        row.sourceId == null ? [] : [[row.sourceId, row] as const],
      ),
    );
    const organizerSourceIds = [...schoolFavorites.keys()];
    const scopedSubscription = { userId };
    const where: Prisma.YoungEventWhereInput = {
      OR: [
        { subscriptions: { some: scopedSubscription } },
        { organizerId: { in: [...legacyFavorites.keys()] } },
        ...schoolOrganizationWhere(organizerSourceIds).OR,
      ],
    };
    const total = await tx.youngEvent.count({ where });
    const rows =
      skip < total
        ? await tx.youngEvent.findMany({
            where,
            skip,
            take: pageSize,
            orderBy: [
              { isActive: "desc" },
              { startAt: { sort: "desc", nulls: "last" } },
              { youngId: "asc" },
            ],
            select: {
              youngId: true,
              name: true,
              startAt: true,
              location: true,
              organizerId: true,
              departmentId: true,
              organizationMembers: {
                where: {
                  OR: [
                    { role: "organizing_unit" },
                    { organizationSourceId: { in: organizerSourceIds } },
                  ],
                },
                select: { organizationSourceId: true, role: true },
              },
              subscriptions: {
                where: scopedSubscription,
                select: {
                  remindSignup: true,
                  remindDeadline: true,
                  remindStart: true,
                },
              },
            },
          })
        : [];
    const events = rows.map((row) => {
      const names = new Set<string>();
      const legacy = row.organizerId && legacyFavorites.get(row.organizerId);
      if (legacy) names.add(legacy.name);
      const sourceIds = new Set(
        row.organizationMembers.map((member) => member.organizationSourceId),
      );
      if (
        row.departmentId &&
        !row.organizationMembers.some(
          (member) => member.role === "organizing_unit",
        )
      ) {
        sourceIds.add(row.departmentId);
      }
      for (const sourceId of sourceIds) {
        const school = schoolFavorites.get(sourceId);
        if (school) names.add(school.name);
      }
      return {
        youngId: row.youngId,
        name: row.name,
        startAt: row.startAt ? formatShanghaiTimestamp(row.startAt) : null,
        location: row.location,
        organizerNames: [...names].sort(),
        directFavorite: row.subscriptions[0] ?? null,
      };
    });

    const organizerOffset = (organizerPage - 1) * pageSize;
    const managed = favorites.slice(
      organizerOffset,
      organizerOffset + pageSize,
    );
    const managedSchoolIds = managed.flatMap((row) =>
      row.sourceId == null ? [] : [row.sourceId],
    );
    const available = managedSchoolIds.length
      ? await tx.$queryRaw<{ sourceId: string }[]>`
          SELECT "organizationSourceId" AS "sourceId"
          FROM "YoungEventOrganizationMember"
          WHERE "organizationSourceId" IN (${Prisma.join(managedSchoolIds)})
          UNION
          SELECT e."departmentId" FROM "YoungEvent" e
          WHERE e."departmentId" IN (${Prisma.join(managedSchoolIds)}) AND NOT EXISTS (
            SELECT 1 FROM "YoungEventOrganizationMember" m
            WHERE m."eventId" = e.id AND m.role = 'organizing_unit'
          )
        `
      : [];
    const availableIds = new Set(available.map((row) => row.sourceId));
    const organizers = managed.map(({ organizerId, sourceId, name }) => ({
      organizerId,
      name,
      hasDetail: sourceId == null || availableIds.has(sourceId),
    }));
    return {
      events: buildPaginatedResponse(events, page, pageSize, total),
      organizers: buildPaginatedResponse(
        organizers,
        organizerPage,
        pageSize,
        favorites.length,
      ),
    };
  });
}
