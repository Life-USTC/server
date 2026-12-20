import type { Prisma } from "@/generated/prisma/client";
import type { Prisma as NodePrisma } from "@/generated/prisma-node/client";

// Partial indexes cannot identify a row without their predicate. Require a
// complete primary key in both clients, including for update and delete.
type RequireKey<Key extends string, Input extends Record<Key, unknown>> = Input;

export type UniqueKeys = [
  RequireKey<
    "id",
    | Prisma.SavedItemWhereUniqueInput
    | Prisma.UserSuspensionWhereUniqueInput
    | NodePrisma.SavedItemWhereUniqueInput
    | NodePrisma.UserSuspensionWhereUniqueInput
  >,
  RequireKey<
    "eventId_role_sourceId",
    | Prisma.YoungEventOrganizationSourceWhereUniqueInput
    | NodePrisma.YoungEventOrganizationSourceWhereUniqueInput
  >,
  RequireKey<
    "eventId_role_organizationSourceId",
    | Prisma.YoungEventOrganizationMemberWhereUniqueInput
    | NodePrisma.YoungEventOrganizationMemberWhereUniqueInput
  >,
];
