import type { Prisma } from "@/generated/prisma/client";
import { newestFirst } from "./admin-moderation-order";

export function listModerationSuspensions(
  tx: Prisma.TransactionClient,
  where: Prisma.UserSuspensionWhereInput,
  take: number,
) {
  return tx.userSuspension.findMany({
    where,
    select: {
      id: true,
      reason: true,
      note: true,
      createdAt: true,
      expiresAt: true,
      liftedAt: true,
      user: { select: { id: true, name: true, username: true } },
    },
    orderBy: newestFirst.prisma,
    take,
  });
}
