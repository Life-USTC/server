import { Prisma } from "@/generated/prisma/client";
import { youngOrganizationSourceId } from "../lib/young-organization-filter";

// Department-only records predate explicit organizing units. Other roles
// still qualify, even when the department has been superseded.
export const youngDepartmentFallbackSql = Prisma.sql`
  e."departmentId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "YoungEventOrganizationMember" unit
    WHERE unit."eventId" = e.id AND unit.role = 'organizing_unit'
  )`;

// Each source can match an event more than once. Deduplicate at the scope
// being counted (directory pair or favorited event).
export const schoolMembershipSources = [
  Prisma.sql`
    SELECT "eventId", "organizationSourceId" AS "sourceId"
    FROM "YoungEventOrganizationMember"`,
  Prisma.sql`
    SELECT e.id AS "eventId", e."departmentId" AS "sourceId"
    FROM "YoungEvent" e WHERE ${youngDepartmentFallbackSql}`,
];

export const schoolMembershipsSql = Prisma.join(
  schoolMembershipSources,
  " UNION ALL ",
);

export function schoolOrganizationWhere(sourceIds: string[]): {
  OR: Prisma.YoungEventWhereInput[];
} {
  return {
    OR: [
      {
        organizationMembers: {
          some: { organizationSourceId: { in: sourceIds } },
        },
      },
      {
        departmentId: { in: sourceIds },
        organizationMembers: { none: { role: "organizing_unit" } },
      },
    ],
  };
}

export function youngOrganizerWhere(
  ids: string[],
): Prisma.YoungEventWhereInput {
  const legacyIds: string[] = [];
  const sourceIds: string[] = [];
  for (const id of ids) {
    const sourceId = youngOrganizationSourceId(id);
    if (sourceId == null) legacyIds.push(id);
    else if (sourceId) sourceIds.push(sourceId);
  }
  const organizerId = legacyIds.length === 1 ? legacyIds[0] : { in: legacyIds };
  if (!sourceIds.length) return { organizerId };
  const school = schoolOrganizationWhere(sourceIds);
  if (!legacyIds.length) return school;
  return { OR: [{ organizerId }, ...school.OR] };
}
