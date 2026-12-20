import { completionRequiredForSubscriptionKind } from "@/features/homeworks/lib/homework-completion-state";
import { homeworkItemResponse } from "@/features/homeworks/server/homework-read-model";
import { type Homework, Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { readSubscribedHomeworkDisplay } from "./subscription-homework-display";

type ViewerRow = Omit<Homework, "id"> & {
  id: string | null;
  subscriptionKind: string | null;
  completedAt: Date | null;
  visibleComments: bigint;
  total: bigint;
};

export async function listSubscribedHomeworkPage(
  userId: string,
  {
    completed,
    dueAtFrom,
    dueAtTo,
    includeDetails = false,
    locale,
    now = new Date(),
    pagination,
    semesterId,
  }: {
    completed?: boolean;
    dueAtFrom?: Date;
    dueAtTo?: Date;
    includeDetails?: boolean;
    locale: AppLocale;
    now?: Date;
    pagination: { page: number; pageSize: number };
    semesterId?: number;
  },
) {
  const { page, pageSize, skip } = normalizePagination(pagination);
  const lowerBound = dueAtFrom
    ? Prisma.sql`AND h."submissionDueAt" >= ${dueAtFrom.toISOString()}::timestamp`
    : Prisma.empty;
  const upperBound = dueAtTo
    ? Prisma.sql`AND h."submissionDueAt" <= ${dueAtTo.toISOString()}::timestamp`
    : Prisma.empty;

  const semester =
    semesterId === undefined
      ? Prisma.empty
      : Prisma.sql`
    AND EXISTS (
      SELECT 1 FROM "Section" s
      WHERE s.id = h."sectionId" AND s."semesterId" = ${semesterId}
    )`;
  const hasCompletion = Prisma.sql`EXISTS (
    SELECT 1 FROM "HomeworkCompletion" c
    WHERE c."homeworkId" = h.id AND c."userId" = ${userId}
  )`;
  // Only the pending filter excludes a teaching assistant's overdue work.
  const completion =
    completed === undefined
      ? Prisma.empty
      : completed
        ? Prisma.sql`AND ${hasCompletion}`
        : Prisma.sql`AND NOT ${hasCompletion}
          AND (sub.kind <> 'teaching_assistant' OR h."submissionDueAt" IS NULL
               OR h."submissionDueAt" > ${now.toISOString()}::timestamp)`;

  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<ViewerRow[]>`
      WITH eligible AS NOT MATERIALIZED (
        SELECT h.id, h."submissionDueAt", h."createdAt", sub.kind::text AS "subscriptionKind"
        FROM "UserSectionSubscription" sub
        JOIN "Homework" h ON h."sectionId" = sub."sectionId"
        WHERE sub."userId" = ${userId} AND h."deletedAt" IS NULL
          ${lowerBound} ${upperBound} ${semester} ${completion}
      ), homework_page AS MATERIALIZED (
        SELECT * FROM eligible
        ORDER BY "submissionDueAt", "createdAt" DESC, id
        LIMIT ${pageSize} OFFSET ${skip}
      ), page_count AS (
        SELECT count(*) AS size FROM homework_page
      )
      SELECT h.*, p."subscriptionKind", completion."completedAt",
        (SELECT count(*) FROM "Comment" comment
         WHERE comment."homeworkId" = p.id AND comment.status <> 'deleted') AS "visibleComments",
        CASE WHEN size < ${pageSize} AND (${skip} = 0 OR size > 0)
          THEN ${skip} + size ELSE (SELECT count(*) FROM eligible) END AS total
      FROM page_count
      LEFT JOIN homework_page p ON true
      LEFT JOIN "Homework" h ON h.id = p.id
      LEFT JOIN "HomeworkCompletion" completion
        ON completion."homeworkId" = p.id AND completion."userId" = ${userId}
      ORDER BY p."submissionDueAt", p."createdAt" DESC, p.id
    `,
  );
  const total = Number(rows[0].total);
  const pageItems = rows.flatMap(
    ({
      id,
      subscriptionKind,
      completedAt,
      visibleComments,
      total: _,
      ...row
    }) =>
      id === null
        ? []
        : [
            homeworkItemResponse({
              ...row,
              id,
              completionRequired:
                completionRequiredForSubscriptionKind(subscriptionKind),
              homeworkCompletions: completedAt ? [{ completedAt }] : [],
              _count: { comments: Number(visibleComments) },
            }),
          ],
  );
  if (pageItems.length === 0)
    return buildPaginatedResponse([], page, pageSize, total);

  // Commit viewer state before reading the public catalog and editor records.
  const display = await readSubscribedHomeworkDisplay(
    pageItems.map(({ id }) => id),
    locale,
    includeDetails,
  );
  const items = pageItems.flatMap((item) => {
    const relations = display.get(item.id);
    return relations ? [{ ...relations, ...item }] : [];
  });
  return buildPaginatedResponse(items, page, pageSize, total);
}
