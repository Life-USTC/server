import { completionRequiredForSubscriptionKind } from "@/features/homeworks/lib/homework-completion-state";
import { homeworkItemResponse } from "@/features/homeworks/server/homework-read-model";
import { type Homework, Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import { countedPageSql, type PageRow, type RowRange } from "@/lib/db/sql-page";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { calendarLocale } from "./subscription-academic-scope";
import {
  type HomeworkDisplay,
  homeworkDescriptionSql,
  homeworkDetailsSql,
  restoreHomeworkDisplay,
} from "./subscription-homework-display";
import {
  type HomeworkFilters,
  homeworkOrder,
  subscribedHomeworksSql,
} from "./subscription-homework-query";
import type {
  SubscriptionScopeOptions,
  UserMemberships,
} from "./subscription-memberships";
import { pageSectionsSql } from "./subscription-section-display";

type ViewerRow = Homework &
  HomeworkDisplay & {
    subscriptionKind: string | null;
    completedAt: Date | null;
    visibleComments: bigint;
  };

type Filters = HomeworkFilters & { locale: AppLocale };

async function readHomeworks(
  userId: string,
  filters: Filters,
  range: RowRange,
  details: Prisma.Sql,
  scope?: SubscriptionScopeOptions,
) {
  const eligible = subscribedHomeworksSql(userId, filters, scope);
  const { locale } = filters;
  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<PageRow<ViewerRow>[]>`
      ${countedPageSql(eligible, homeworkOrder, range)},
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
      ORDER BY ${homeworkOrder}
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

export async function listCalendarHomeworkItems(
  memberships: UserMemberships,
  sectionIds: readonly number[],
  {
    dateFrom,
    dateTo,
    now,
    locale,
  }: {
    dateFrom: Date;
    dateTo: Date;
    now: Date;
    locale: string;
  },
) {
  if (!sectionIds.length) return [];
  return (
    await readHomeworks(
      memberships.userId,
      {
        completed: false,
        dueAtFrom: dateFrom,
        dueAtTo: dateTo,
        now,
        locale: calendarLocale(locale),
      },
      "window",
      homeworkDescriptionSql,
      { subscriptionKinds: memberships, sectionIds },
    )
  ).data;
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
