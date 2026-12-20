import type { AdminCommentStatusFilter } from "@/features/admin/lib/admin-moderation-filters";
import { prisma, withUserDbReadSnapshot } from "@/lib/db/prisma";
import { readModerationComments } from "./admin-comment-identity-read";
import {
  adminDescriptionInclude,
  buildAdminDescriptionWhere,
} from "./admin-description-filters";
import {
  adminHomeworkInclude,
  buildAdminHomeworkWhere,
} from "./admin-homework-filters";
import {
  moderationDescriptionOrder,
  moderationHomeworkOrder,
  newestFirst,
} from "./admin-moderation-order";
import { buildCommentWhere } from "./admin-moderation-page-filters";

export async function listAdminModerationComments({
  adminUserId,
  pageSize,
  skip,
  status,
}: {
  adminUserId: string;
  pageSize: number;
  skip: number;
  status: AdminCommentStatusFilter;
}) {
  const where = buildCommentWhere(status);

  return withUserDbReadSnapshot(adminUserId, async (tx) => {
    const data = await readModerationComments(tx, adminUserId, "rest", () =>
      tx.comment.findMany({
        where,
        include: {
          user: { select: { name: true } },
          section: {
            select: {
              jwId: true,
              code: true,
              course: { select: { jwId: true, code: true, nameCn: true } },
            },
          },
          course: { select: { jwId: true, code: true, nameCn: true } },
          teacher: { select: { id: true, nameCn: true } },
          homework: {
            select: {
              id: true,
              title: true,
              section: { select: { code: true, jwId: true } },
            },
          },
          sectionTeacher: {
            select: {
              section: {
                select: {
                  jwId: true,
                  code: true,
                  course: { select: { jwId: true, code: true, nameCn: true } },
                },
              },
              teacher: { select: { nameCn: true } },
            },
          },
          youngEvent: {
            select: { id: true, name: true, youngId: true },
          },
        },
        orderBy: newestFirst,
        skip,
        take: pageSize,
      }),
    );
    const total = await tx.comment.count({ where });
    return { data, total };
  });
}

export async function listAdminModerationDescriptions({
  hasContent,
  pageSize,
  search,
  skip,
  targetType,
}: {
  hasContent: string;
  pageSize: number;
  search: string;
  skip: number;
  targetType: string;
}) {
  const where = buildAdminDescriptionWhere({ hasContent, search, targetType });
  const [data, total] = await Promise.all([
    prisma.description.findMany({
      where,
      include: adminDescriptionInclude,
      orderBy: moderationDescriptionOrder,
      skip,
      take: pageSize,
    }),
    prisma.description.count({ where }),
  ]);
  return { data, total };
}

export async function listAdminModerationHomeworks({
  pageSize,
  search,
  skip,
  status,
}: {
  pageSize: number;
  search: string;
  skip: number;
  status: string;
}) {
  const where = buildAdminHomeworkWhere({ search, status });
  const [data, total] = await Promise.all([
    prisma.homework.findMany({
      where,
      include: adminHomeworkInclude,
      orderBy: moderationHomeworkOrder,
      skip,
      take: pageSize,
    }),
    prisma.homework.count({ where }),
  ]);
  return { data, total };
}
