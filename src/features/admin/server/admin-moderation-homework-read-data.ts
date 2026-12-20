import type { Prisma } from "@/generated/prisma/client";
import { moderationHomeworkOrder } from "./admin-moderation-order";

export function listModerationHomeworks(
  tx: Prisma.TransactionClient,
  where: Prisma.HomeworkWhereInput,
  take: number,
) {
  return tx.homework.findMany({
    where,
    select: {
      id: true,
      title: true,
      deletedAt: true,
      createdAt: true,
      submissionDueAt: true,
      section: {
        select: {
          jwId: true,
          code: true,
          course: { select: { jwId: true, code: true, nameCn: true } },
        },
      },
      createdBy: { select: { id: true, name: true, username: true } },
      deletedBy: { select: { id: true, name: true, username: true } },
    },
    orderBy: moderationHomeworkOrder.prisma,
    take,
  });
}
