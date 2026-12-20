import type { Prisma } from "@/generated/prisma/client";
import { moderationDescriptionOrder } from "./admin-moderation-order";

export function listModerationDescriptions(
  tx: Prisma.TransactionClient,
  where: Prisma.DescriptionWhereInput,
  take: number,
) {
  return tx.description.findMany({
    where,
    select: {
      id: true,
      content: true,
      updatedAt: true,
      lastEditedAt: true,
      course: { select: { jwId: true, code: true, nameCn: true } },
      section: {
        select: {
          jwId: true,
          code: true,
          course: { select: { nameCn: true } },
        },
      },
      teacher: { select: { id: true, nameCn: true } },
      homework: {
        select: {
          id: true,
          title: true,
          section: { select: { jwId: true } },
        },
      },
      lastEditedBy: { select: { id: true, name: true, username: true } },
    },
    orderBy: moderationDescriptionOrder.prisma,
    take,
  });
}
