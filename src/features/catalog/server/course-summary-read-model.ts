import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";

import { normalizePagination } from "@/lib/pagination";

import {
  paginatedCourseQuery,
  readCourseSummaryRows,
} from "./academic-paginated-queries";
import { cachedCatalogListRead, emptyCatalogPage } from "./catalog-list-cache";
import { normalizeCourseFilters } from "./course-query-filters";
import {
  buildCourseListWhere,
  type CourseListFilters,
} from "./course-section-query-filters";

export const COURSE_SUMMARY_DEFAULT_ORDER_BY = [
  { code: "asc" },
  { jwId: "asc" },
] satisfies Prisma.CourseOrderByWithRelationInput[];

type CourseListInput = {
  filters: CourseListFilters;
  locale?: AppLocale;
  pagination: { page: number; pageSize: number };
};
type CourseRows = Awaited<ReturnType<typeof readCourseSummaryRows>>;
type WindowPage = { page: number; pageSize: number; hasNextPage: boolean };
type ExactPage = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};
export function listCourseSummaries(
  input: CourseListInput,
): Promise<{ data: CourseRows; pagination: ExactPage }>;
export function listCourseSummaries(
  input: CourseListInput,
  mode: "window",
): Promise<{ data: CourseRows; pagination: WindowPage }>;
export function listCourseSummaries(
  { filters: input, locale = DEFAULT_LOCALE, pagination }: CourseListInput,
  mode?: "window",
) {
  const filters = normalizeCourseFilters(input);
  if (!filters) {
    if (mode !== "window") return emptyCatalogPage(pagination);
    const { page, pageSize } = normalizePagination(pagination);
    return Promise.resolve({
      data: [],
      pagination: { page, pageSize, hasNextPage: false },
    });
  }
  return cachedCatalogListRead({
    filters,
    kind: "courses",
    locale,
    pagination,
    shape: mode === "window" ? "summary-window" : "summary",
    load: async () => {
      const where = buildCourseListWhere(filters);
      const read = (skip: number, take: number) =>
        readCourseSummaryRows(
          where,
          COURSE_SUMMARY_DEFAULT_ORDER_BY,
          locale,
          skip,
          take,
        );
      if (mode === "window") {
        const { page, pageSize, skip } = normalizePagination(pagination);
        const rows = await read(skip, pageSize + 1);
        return {
          data: rows.slice(0, pageSize),
          pagination: { page, pageSize, hasNextPage: rows.length > pageSize },
        };
      }
      return paginatedCourseQuery(
        pagination.page,
        pagination.pageSize,
        where,
        COURSE_SUMMARY_DEFAULT_ORDER_BY,
        locale,
      );
    },
  });
}
