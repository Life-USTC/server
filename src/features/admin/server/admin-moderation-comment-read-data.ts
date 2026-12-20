import type { Prisma } from "@/generated/prisma/client";
import { readModerationComments } from "./admin-comment-identity-read";
import { newestFirst } from "./admin-moderation-order";

export function listModerationComments(
  tx: Prisma.TransactionClient,
  adminUserId: string,
  where: Prisma.CommentWhereInput,
  take: number,
) {
  return readModerationComments(tx, adminUserId, "web", () =>
    tx.comment.findMany({
      where,
      select: {
        id: true,
        body: true,
        authorName: true,
        status: true,
        isAnonymous: true,
        moderationNote: true,
        createdAt: true,
        userId: true,
        user: { select: { id: true, name: true, username: true } },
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
            section: { select: { jwId: true } },
            title: true,
          },
        },
        sectionTeacher: {
          select: {
            section: {
              select: {
                jwId: true,
                code: true,
                course: { select: { nameCn: true } },
              },
            },
            teacher: { select: { nameCn: true } },
          },
        },
      },
      orderBy: newestFirst.prisma,
      take,
    }),
  );
}
