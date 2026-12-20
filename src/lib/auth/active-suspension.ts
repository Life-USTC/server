import { Prisma } from "@/generated/prisma/client";

export function activeSuspensionWhere(
  now: Date,
): Prisma.UserSuspensionWhereInput {
  return {
    liftedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}

// SQL readers alias UserSuspension as s. Both a filter and its displayed
// row compare UTC timestamps against the same statement start.
export const activeSuspensionSql = Prisma.sql`s."liftedAt" IS NULL AND
  (s."expiresAt" IS NULL OR s."expiresAt" > (statement_timestamp() AT TIME ZONE 'UTC'))`;
