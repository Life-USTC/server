import { completionRequiredForSubscriptionKind } from "@/features/homeworks/lib/homework-completion-state";
import { homeworkItemResponse } from "@/features/homeworks/server/homework-read-model";
import { type Homework, Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import { countedPageSql, type PageRow, type RowRange } from "@/lib/db/sql-page";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import {
  type HomeworkDisplay,
  homeworkDescriptionSql,
  homeworkDetailsSql,
  restoreHomeworkDisplay,
} from "./subscription-homework-display";
import { pageSectionsSql } from "./subscription-section-display";

type ViewerRow = Homework &
  HomeworkDisplay & {
    subscriptionKind: string | null;
    completedAt: Date | null;
    visibleComments: bigint;
  };

type Filters = {
  completed?: boolean;
  dueAtFrom?: Date;
  dueAtTo?: Date;
  locale: AppLocale;
  now?: Date;
  semesterId?: number;
};

async function readHomeworks(
  userId: string,
  {
    completed,
    dueAtFrom,
    dueAtTo,
    locale,
    now = new Date(),
    semesterId,
  }: Filters,
  range: RowRange,
  details: Prisma.Sql,
) {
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
      WHERE s.id = sub."sectionId" AND s."semesterId" = ${semesterId}
    )`;
  // Reuse the agenda's owner, teaching assistant and deadline rules only
  // for pending work. History also includes completed and overdue items.
  const source =
    completed === false
      ? Prisma.sql`JOIN LATERAL public.pending_section_homeworks(
        sub."sectionId", sub.kind, ${now.toISOString()}::timestamptz
      ) h ON true`
      : Prisma.sql`JOIN "Homework" h ON h."sectionId" = sub."sectionId" AND h."deletedAt" IS NULL`;
  const completion = completed
    ? Prisma.sql`AND EXISTS (
        SELECT FROM "HomeworkCompletion" c
        WHERE c."homeworkId"=h.id AND c."userId"=${userId}
      )`
    : Prisma.empty;
  const eligible = Prisma.sql`
    SELECT h.id, h."submissionDueAt", h."createdAt", sub."sectionId", sub.kind::text AS "subscriptionKind"
    FROM "UserSectionSubscription" sub
    ${source}
    WHERE sub."userId" = ${userId} ${lowerBound} ${upperBound} ${semester} ${completion}
  `;
  const orderBy = Prisma.sql`p."submissionDueAt", p."createdAt" DESC, p.id`;
  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<PageRow<ViewerRow>[]>`
      ${countedPageSql(eligible, orderBy, range)},
      sections AS MATERIALIZED (${pageSectionsSql})
      SELECT page_total.total, h.*, p."subscriptionKind", completion."completedAt",
        (SELECT count(*) FROM "Comment" comment
         WHERE comment."homeworkId" = p.id AND comment.status <> 'deleted') AS "visibleComments",
        s.section, ${details} AS details
      FROM page_total
      LEFT JOIN page_rows p ON true
      LEFT JOIN "Homework" h ON h.id = p.id
      LEFT JOIN sections s ON s.id = p."sectionId"
      LEFT JOIN "HomeworkCompletion" completion
        ON completion."homeworkId" = p.id AND completion."userId" = ${userId}
      ORDER BY ${orderBy}
    `,
  );
  const items = rows.flatMap((row) => {
    if (row.id === null) return [];
    const {
      section,
      details,
      subscriptionKind,
      completedAt,
      visibleComments,
      total: _,
      ...homework
    } = row;
    return [
      {
        ...restoreHomeworkDisplay({ section, details }, locale),
        ...homeworkItemResponse({
          ...homework,
          completionRequired:
            completionRequiredForSubscriptionKind(subscriptionKind),
          homeworkCompletions: completedAt ? [{ completedAt }] : [],
          _count: { comments: Number(visibleComments) },
        }),
      },
    ];
  });
  return { data: items, total: Number(rows[0].total) };
}

export async function listSubscribedHomeworkItems(
  userId: string,
  options: Filters & { limit: number },
) {
  return (
    await readHomeworks(
      userId,
      options,
      { limit: options.limit },
      homeworkDescriptionSql,
    )
  ).data;
}

export async function listSubscribedHomeworkPage(
  userId: string,
  options: Filters & {
    includeDetails?: boolean;
    pagination: { page: number; pageSize: number };
  },
) {
  const page = normalizePagination(options.pagination);
  const { data, total } = await readHomeworks(
    userId,
    options,
    page,
    options.includeDetails ? homeworkDetailsSql : Prisma.sql`NULL::jsonb`,
  );
  return buildPaginatedResponse(data, page.page, page.pageSize, total);
}
