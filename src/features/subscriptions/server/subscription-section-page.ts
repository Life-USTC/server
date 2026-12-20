import type { SectionCompactRecord } from "@/features/catalog/server/academic-summary-dto-mappers";
import { restoreSectionDates } from "@/features/catalog/server/section-course-sql";
import { Prisma } from "@/generated/prisma/client";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import { countedPageSql, type PageRow } from "@/lib/db/sql-page";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import type { SubscriptionKind } from "../lib/subscription-kind";
import {
  pageSectionsSql,
  type RawSection,
  restoreSection,
} from "./subscription-section-display";

type Membership = {
  kind: SubscriptionKind;
  section: RawSection;
  teachers: SectionCompactRecord["teachers"];
};

const sectionOrder = Prisma.sql`p."termId" DESC, p.code, p."jwId"`;

function membershipsSql(userId: string, semesterId?: number) {
  return Prisma.sql`
    SELECT sub.kind::text AS kind, sub."sectionId", s.code, s."jwId",
           term."jwId" AS "termId", term."startDate", term."endDate"
    FROM "UserSectionSubscription" sub
    JOIN "Section" s ON s.id=sub."sectionId"
    LEFT JOIN "Semester" term ON term.id=s."semesterId"
    WHERE sub."userId"=${userId}
      ${semesterId === undefined ? Prisma.empty : Prisma.sql`AND s."semesterId"=${semesterId}`}
  `;
}

// Compact calendar rows include public teacher identity, never contact details.
// GraphQL resolves teachers independently and doesn't need the extra lookup.
const teachersSql = Prisma.sql`COALESCE((
  SELECT jsonb_agg(jsonb_build_object(
    'id', t.id, 'jwId', t."jwId", 'personId', t."personId", 'code', t.code,
    'nameCn', t."nameCn", 'nameEn', t."nameEn"
  ) ORDER BY t.id)
  FROM "_SectionTeachers" st JOIN "Teacher" t ON t.id=st."B"
  WHERE st."A"=p."sectionId"
), '[]'::jsonb)`;

function membershipDetailsSql(includeTeachers: boolean) {
  return Prisma.sql`
    , sections AS (${pageSectionsSql})
    SELECT page_total.*, p.kind, s.section,
      ${includeTeachers ? teachersSql : Prisma.sql`'[]'::jsonb`} AS teachers
    FROM page_total
    LEFT JOIN page_rows p ON true
    LEFT JOIN sections s ON s.id=p."sectionId"
    ORDER BY ${sectionOrder}
  `;
}

function calendarMembership({ kind, section, teachers }: Membership) {
  return { kind, section: { ...restoreSectionDates(section), teachers } };
}

type MembershipPageOptions = {
  semesterId?: number;
  pagination: { page: number; pageSize: number };
};

async function membershipPage<T>(
  userId: string,
  { semesterId, pagination }: MembershipPageOptions,
  includeTeachers: boolean,
  project: (row: Membership) => T,
) {
  const page = normalizePagination(pagination);
  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<PageRow<Membership, "kind">[]>`
      ${countedPageSql(membershipsSql(userId, semesterId), sectionOrder, page)}
      ${membershipDetailsSql(includeTeachers)}
    `,
  );
  const data = rows.flatMap((row) => (row.kind === null ? [] : [project(row)]));
  return buildPaginatedResponse(
    data,
    page.page,
    page.pageSize,
    Number(rows[0].total),
  );
}

export function listSubscribedMembershipPage(
  userId: string,
  options: MembershipPageOptions & { locale?: AppLocale },
) {
  return membershipPage(userId, options, false, ({ kind, section }) => ({
    kind,
    section: restoreSection(section, options.locale ?? DEFAULT_LOCALE),
  }));
}

export function listSubscribedCalendarSectionPage(
  userId: string,
  options: MembershipPageOptions,
) {
  return membershipPage(userId, options, true, calendarMembership);
}

// Full calendar reads and the five-section preview use the same order as
// the paged list. A missing owner remains distinct from an empty collection.
export async function readCalendarMemberships(userId: string, today?: string) {
  const current =
    today === undefined
      ? Prisma.sql`true`
      : Prisma.sql`
    ("startDate" IS NULL OR "startDate" <= ${today}::date)
    AND ("endDate" IS NULL OR "endDate" >= ${today}::date)
  `;
  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<(PageRow<Membership, "kind"> & { currentTotal: bigint })[]>`
      WITH memberships AS MATERIALIZED (${membershipsSql(userId)}),
      page_rows AS MATERIALIZED (
        SELECT p.* FROM memberships p WHERE ${current}
        ORDER BY ${sectionOrder}
        ${today === undefined ? Prisma.empty : Prisma.sql`LIMIT 5`}
      ), page_total AS (
        SELECT count(*) AS total, count(*) FILTER (WHERE ${current}) AS "currentTotal"
        FROM memberships
        HAVING EXISTS (SELECT FROM "User" WHERE id=${userId})
      )
      ${membershipDetailsSql(true)}
    `,
  );
  if (!rows.length) return null;
  return {
    sectionCount: Number(rows[0].total),
    currentSemesterSectionCount: Number(rows[0].currentTotal),
    sections: rows.flatMap((row) =>
      row.kind === null ? [] : [calendarMembership(row)],
    ),
  };
}
