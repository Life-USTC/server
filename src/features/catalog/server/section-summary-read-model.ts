import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma, prisma } from "@/lib/db/prisma";
import { buildSqlPageResponse, type PageRow } from "@/lib/db/sql-page";
import { normalizePagination } from "@/lib/pagination";
import { paginatedSectionCatalogQuery } from "./academic-paginated-queries";
import { sectionCatalogInclude } from "./academic-query-includes";
import {
  type SectionSummaryRecord,
  toSectionSummaryDto,
} from "./academic-summary-dto-mappers";
import {
  catalogIdPageSql,
  readAggregateFilteredCatalogRows,
} from "./catalog-aggregate-read";
import { cachedCatalogListRead, emptyCatalogPage } from "./catalog-list-cache";
import {
  buildSectionListQuery,
  type SectionListFilters,
} from "./course-section-query-filters";
import { normalizeSectionFilters } from "./section-query-filters";

export const SECTION_SUMMARY_DEFAULT_ORDER_BY = [
  { semester: { jwId: "desc" } },
  { jwId: "asc" },
] satisfies Prisma.SectionOrderByWithRelationInput[];

// Only hydrate the page (or group preview) selected in this same snapshot.
// Keep the projection aligned with sectionSummarySelect. In particular,
// embedded instructors expose identity fields only.
export const sectionSummaryColumns = Prisma.sql`
  s.id, s."jwId", s.code, s.credits, s."stdCount", s."limitCount",
  s."courseId", s."semesterId", s."campusId", s."openDepartmentId",
  json_build_object(
    'id', c.id, 'jwId', c."jwId", 'code', c.code, 'nameCn', c."nameCn", 'nameEn', c."nameEn"
  ) AS course,
  CASE WHEN m.id IS NOT NULL THEN json_build_object(
    'id', m.id, 'jwId', m."jwId", 'code', m.code, 'nameCn', m."nameCn"
  ) END AS semester,
  CASE WHEN campus.id IS NOT NULL THEN json_build_object(
    'id', campus.id, 'jwId', campus."jwId", 'code', campus.code,
    'nameCn', campus."nameCn", 'nameEn', campus."nameEn"
  ) END AS campus,
  (SELECT coalesce(json_agg(json_build_object(
      'id', t.id, 'jwId', t."jwId", 'code', t.code, 'personId', t."personId",
      'nameCn', t."nameCn", 'nameEn', t."nameEn"
    ) ORDER BY t.id), '[]')
    FROM "_SectionTeachers" st JOIN "Teacher" t ON t.id = st."B"
    WHERE st."A" = s.id
  ) AS teachers`;

export const sectionSummaryRelations = Prisma.sql`
  LEFT JOIN LATERAL unnest(page.ids) WITH ORDINALITY selected(id, position) ON true
  LEFT JOIN "Section" s ON s.id = selected.id
  LEFT JOIN "Course" c ON c.id = s."courseId"
  LEFT JOIN "Semester" m ON m.id = s."semesterId"
  LEFT JOIN "Campus" campus ON campus.id = s."campusId"`;

export async function readSectionSummaryPage(input: {
  filters: SectionListFilters;
  joinedSectionIds?: number[];
  pagination: { page: number; pageSize: number };
  locale: AppLocale;
}) {
  const page = normalizePagination(input.pagination);
  const rows = await prisma.$queryRaw<PageRow<SectionSummaryRecord>[]>`
    SELECT page.total, ${sectionSummaryColumns}
    FROM (${catalogIdPageSql("sections", input, page)}) page
    ${sectionSummaryRelations}
    ORDER BY selected.position`;
  return buildSqlPageResponse(rows, "id", page, (row) =>
    toSectionSummaryDto(row, input.locale),
  );
}

export async function listSectionSummaries({
  filters: input,
  locale = DEFAULT_LOCALE,
  pagination,
}: {
  filters: SectionListFilters;
  locale?: AppLocale;
  pagination: {
    page: number;
    pageSize: number;
  };
}) {
  const filters = normalizeSectionFilters(input);
  if (!filters) return emptyCatalogPage(pagination);
  return cachedCatalogListRead({
    filters,
    kind: "sections",
    locale,
    pagination,
    shape: "summary",
    load: () => readSectionSummaryPage({ filters, locale, pagination }),
  });
}

export async function listSections({
  filters: input,
  locale = DEFAULT_LOCALE,
  pagination,
}: {
  filters: SectionListFilters;
  locale?: AppLocale;
  pagination: {
    page: number;
    pageSize: number;
  };
}) {
  const filters = normalizeSectionFilters(input);
  if (!filters) return emptyCatalogPage(pagination);
  return cachedCatalogListRead({
    filters,
    kind: "sections",
    locale,
    pagination,
    shape: "catalog",
    load: async () => {
      if (filters.teacherCount !== undefined)
        return readAggregateFilteredCatalogRows(
          "sections",
          { filters, locale, pagination },
          (ids, locale) =>
            getPrisma(locale).section.findMany({
              where: { id: { in: ids } },
              include: sectionCatalogInclude,
            }),
        );
      const { where, orderBy } = buildSectionListQuery(filters);
      return paginatedSectionCatalogQuery(
        pagination.page,
        pagination.pageSize,
        where,
        orderBy ? [orderBy, { jwId: "asc" }] : SECTION_SUMMARY_DEFAULT_ORDER_BY,
        locale,
      );
    },
  });
}
