import {
  homeworkDescriptionJoin,
  homeworkDescriptionSql,
  homeworkDetailsSql,
  type RawDetails,
  restoreHomeworkDetails,
} from "@/features/homeworks/server/homework-details";
import {
  type HomeworkRow,
  homeworkFields,
  homeworkItemResponse,
  homeworkOrder,
  readHomeworkRows,
} from "@/features/homeworks/server/homework-viewer-query";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { countedPageSql, type PageRow, type RowRange } from "@/lib/db/sql-page";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { calendarLocale } from "./subscription-academic-scope";
import {
  type HomeworkFilters,
  subscribedHomeworksSql,
} from "./subscription-homework-query";
import type {
  SubscriptionScopeOptions,
  UserMemberships,
} from "./subscription-memberships";
import {
  pageSectionsSql,
  type RawSection,
  restoreSection,
} from "./subscription-section-display";

type ViewerRow = HomeworkRow & {
  section: RawSection;
  details: RawDetails | null;
};

type Filters = HomeworkFilters & { locale: AppLocale };

async function readHomeworks(
  userId: string,
  filters: Filters,
  range: RowRange,
  details: Prisma.Sql | null,
  scope?: SubscriptionScopeOptions,
) {
  const eligible = subscribedHomeworksSql(userId, filters, scope);
  const { locale } = filters;
  const rows = await readHomeworkRows<PageRow<ViewerRow>>(
    userId,
    Prisma.sql`
      ${countedPageSql(eligible, homeworkOrder, range)},
      sections AS MATERIALIZED (${pageSectionsSql})
      SELECT page_total.total, ${homeworkFields}, p."subscriptionKind", p."completedAt",
        s.section, ${details ?? Prisma.sql`NULL::jsonb`} AS details
      FROM page_total
      LEFT JOIN page_rows p ON true
      LEFT JOIN "Homework" h ON h.id = p.id
      LEFT JOIN sections s ON s.id = p."sectionId"
      ${details ? homeworkDescriptionJoin : Prisma.empty}
      ORDER BY ${homeworkOrder}
    `,
  );
  const items = rows.flatMap((row) => {
    if (row.id === null) return [];
    const { section, details, total: _, ...homework } = row;
    return [
      {
        ...homeworkItemResponse(homework),
        ...restoreHomeworkDetails(details),
        section: restoreSection(section, locale),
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
      "all",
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
    options.includeDetails ? homeworkDetailsSql : null,
  );
  return buildPaginatedResponse(data, page.page, page.pageSize, total);
}
