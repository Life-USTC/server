import type { Prisma } from "@/generated/prisma/client";

export function activeSuspensionWhere(
  now: Date,
): Prisma.UserSuspensionWhereInput {
  return {
    liftedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}
