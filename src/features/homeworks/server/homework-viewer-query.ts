import {
  type Homework,
  Prisma,
  type SubscriptionKind,
} from "@/generated/prisma/client";
import { prisma, withUserDbContext } from "@/lib/db/prisma";
import { completionRequiredForSubscriptionKind } from "../lib/homework-completion-state";

export type HomeworkRow = Homework & {
  subscriptionKind: SubscriptionKind | null;
  completedAt: Date | null;
  visibleComments: bigint;
};

export const homeworkOrder = Prisma.sql`p."submissionDueAt", p."createdAt" DESC, p.id`;

// Keep the public fields explicit. Descriptions and editor identities are
// selected separately only when requested.
export const homeworkColumns = Prisma.sql`
  h.id, h.title, h."isMajor", h."requiresTeam", h."publishedAt", h."submissionStartAt",
  h."submissionDueAt", h."createdAt", h."updatedAt", h."deletedAt", h."sectionId",
  h."createdById", h."updatedById", h."deletedById"
`;

export const homeworkFields = Prisma.sql`
  ${homeworkColumns},
  (SELECT count(*) FROM "Comment" comment
   WHERE comment."homeworkId" = h.id AND comment.status <> 'deleted') AS "visibleComments"
`;

// Pending candidates already exclude every completion. For completed-only
// lists an inner join both filters and returns the viewer's timestamp.
export function homeworkCompletionSql(
  userId?: string | null,
  completed?: boolean,
) {
  if (!userId || completed === false)
    return {
      field: Prisma.sql`NULL::timestamp AS "completedAt"`,
      join: Prisma.empty,
    };
  return {
    field: Prisma.sql`completion."completedAt"`,
    join: Prisma.sql`${completed ? Prisma.sql`JOIN` : Prisma.sql`LEFT JOIN`} "HomeworkCompletion" completion
      ON completion."homeworkId" = h.id AND completion."userId" = ${userId}`,
  };
}

// Section assignments are public even to a nonmember. Only signed requests
// read viewer state. Neither missing relation can remove a homework row.
export function homeworkViewerSql(userId?: string | null, sectionId?: number) {
  const completion = homeworkCompletionSql(userId);
  if (!userId)
    return {
      fields: Prisma.sql`NULL::text AS "subscriptionKind", ${completion.field}`,
      joins: Prisma.empty,
    };
  // The section viewer still needs its membership on an empty list.
  const section =
    sectionId === undefined
      ? Prisma.sql`h."sectionId"`
      : Prisma.sql`${sectionId}::integer`;
  return {
    fields: Prisma.sql`sub.kind::text AS "subscriptionKind", ${completion.field}`,
    joins: Prisma.sql`
      LEFT JOIN "UserSectionSubscription" sub
        ON sub."sectionId"=${section} AND sub."userId"=${userId}
      ${completion.join}`,
  };
}

export function readHomeworkRows<Row>(
  userId: string | null | undefined,
  sql: Prisma.Sql,
) {
  return userId
    ? withUserDbContext(userId, (tx) => tx.$queryRaw<Row[]>(sql))
    : prisma.$queryRaw<Row[]>(sql);
}

export function homeworkItemResponse(row: HomeworkRow) {
  const { subscriptionKind, completedAt, visibleComments, ...homework } = row;
  return {
    ...homework,
    completionRequired: completionRequiredForSubscriptionKind(subscriptionKind),
    completion: completedAt ? { completedAt } : null,
    commentCount: Number(visibleComments),
  };
}
