import type { Prisma } from "@/generated/prisma/client";
import { youngOrganizationSourceId } from "../lib/young-organization-filter";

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
