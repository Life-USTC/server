import { localizedNameSelect } from "@/features/section-detail/server/section-page-name-selects";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { normalizePagination } from "@/lib/pagination";
import { cachedCatalogListRead } from "./catalog-list-cache";
import type { CatalogTableFilters } from "./catalog-table-query";
import {
  buildCourseListWhere,
  normalizeCourseFilters,
} from "./course-query-filters";
import { COURSE_SUMMARY_DEFAULT_ORDER_BY } from "./course-summary-read-model";
import { listSectionSummaries } from "./section-summary-read-model";
import { listTeacherSummaries } from "./teacher-summary-read-model";

type TableListInput = {
  filters: CatalogTableFilters;
  locale?: AppLocale;
  pagination: { page: number; pageSize: number };
};

export function listCourseTableSummaries(input: TableListInput) {
  const locale = input.locale ?? DEFAULT_LOCALE;
  const pagination = normalizePagination(input.pagination);
  const filters = normalizeCourseFilters(input.filters);
  return cachedCatalogListRead({
    filters,
    kind: "courses",
    locale,
    pagination,
    shape: "web-course-window-v2",
    load: async () => {
      const rows = await getPrisma(locale).course.findMany({
        where: buildCourseListWhere(filters),
        orderBy: COURSE_SUMMARY_DEFAULT_ORDER_BY,
        skip: pagination.skip,
        take: pagination.pageSize + 1,
        select: {
          id: true,
          jwId: true,
          code: true,
          ...localizedNameSelect,
          category: { select: localizedNameSelect },
          classType: { select: localizedNameSelect },
          educationLevel: { select: localizedNameSelect },
        },
      });
      return {
        data: rows.slice(0, pagination.pageSize),
        pagination: {
          page: pagination.page,
          pageSize: pagination.pageSize,
          hasNextPage: rows.length > pagination.pageSize,
        },
      };
    },
  });
}

// Same projections and exact pagination as REST/GraphQL/MCP; one cached result.
export const listTeacherTableSummaries = (input: TableListInput) =>
  listTeacherSummaries(input);
export const listSectionTableSummaries = (input: TableListInput) =>
  listSectionSummaries(input);
