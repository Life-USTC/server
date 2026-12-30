import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { normalizePagination } from "@/lib/pagination";
import { paginatedQuery } from "@/lib/query-pagination";
import { courseInclude } from "./academic-query-includes";
import { toCourseDto } from "./academic-summary-dto-mappers";
import { cachedCatalogListRead, emptyCatalogPage } from "./catalog-list-cache";
import {
  buildCourseListWhere,
  normalizeCourseFilters,
} from "./catalog-query-filters";
import type { CourseListFilters } from "./course-section-filter-types";

type CourseListInput = {
  filters: CourseListFilters;
  locale?: AppLocale;
  pagination: { page: number; pageSize: number };
};
type CourseRows = ReturnType<typeof toCourseDto>[];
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
      const course = getPrisma(locale).course;
      const where = buildCourseListWhere(filters);
      const read = async (skip: number, take: number) =>
        (
          await course.findMany({
            where,
            orderBy: [{ code: "asc" }, { jwId: "asc" }],
            include: courseInclude,
            skip,
            take,
          })
        ).map((row) => toCourseDto(row, locale));
      if (mode === "window") {
        const { page, pageSize, skip } = normalizePagination(pagination);
        const rows = await read(skip, pageSize + 1);
        return {
          data: rows.slice(0, pageSize),
          pagination: { page, pageSize, hasNextPage: rows.length > pageSize },
        };
      }
      return paginatedQuery(
        read,
        () => course.count({ where }),
        pagination.page,
        pagination.pageSize,
      );
    },
  });
}
