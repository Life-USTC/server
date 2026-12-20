import {
  courseInclude,
  sectionCatalogInclude,
} from "@/features/catalog/server/academic-query-includes";
import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { paginatedQuery } from "@/lib/query-pagination";
import { toCourseDto } from "./academic-summary-dto-mappers";

export function paginatedSectionCatalogQuery(
  page: number,
  pageSize?: number,
  where?: Prisma.SectionWhereInput,
  orderBy?:
    | Prisma.SectionOrderByWithRelationInput
    | Prisma.SectionOrderByWithRelationInput[],
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const prisma = getPrisma(locale);
  return paginatedQuery(
    (skip, take) =>
      prisma.section.findMany({
        where,
        skip,
        take,
        include: sectionCatalogInclude,
        orderBy,
      }),
    () => prisma.section.count({ where }),
    page,
    pageSize,
  );
}

export function readCourseSummaryRows(
  where: Prisma.CourseWhereInput | undefined,
  orderBy: Prisma.CourseOrderByWithRelationInput[],
  locale: AppLocale,
  skip: number,
  take: number,
) {
  return getPrisma(locale)
    .course.findMany({ where, skip, take, include: courseInclude, orderBy })
    .then((rows) => rows.map((row) => toCourseDto(row, locale)));
}

export function paginatedCourseQuery(
  page: number,
  pageSize: number,
  where: Prisma.CourseWhereInput | undefined,
  orderBy: Prisma.CourseOrderByWithRelationInput[],
  locale: AppLocale,
) {
  return paginatedQuery(
    (skip, take) => readCourseSummaryRows(where, orderBy, locale, skip, take),
    () => getPrisma(locale).course.count({ where }),
    page,
    pageSize,
  );
}
