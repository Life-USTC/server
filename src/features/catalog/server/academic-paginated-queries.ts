import {
  courseInclude,
  sectionCatalogInclude,
  sectionSummarySelect,
  teacherPublicListSelect,
} from "@/features/catalog/server/academic-query-includes";
import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { paginatedQuery } from "@/lib/query-pagination";
import {
  toCourseDto,
  toSectionSummaryDto,
  toTeacherListDto,
} from "./academic-summary-dto-mappers";

export function paginatedSectionSummaryQuery(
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
        select: sectionSummarySelect,
        orderBy,
      }),
    () => prisma.section.count({ where }),
    page,
    pageSize,
  ).then((result) => ({
    ...result,
    data: result.data.map((item) => toSectionSummaryDto(item, locale)),
  }));
}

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

export function paginatedTeacherQuery(
  page: number,
  pageSize?: number,
  where?: Prisma.TeacherWhereInput,
  orderBy?:
    | Prisma.TeacherOrderByWithRelationInput
    | Prisma.TeacherOrderByWithRelationInput[],
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const prisma = getPrisma(locale);
  return paginatedQuery(
    (skip, take) =>
      prisma.teacher.findMany({
        where,
        skip,
        take,
        select: teacherPublicListSelect,
        orderBy,
      }),
    () => prisma.teacher.count({ where }),
    page,
    pageSize,
  ).then((result) => ({
    ...result,
    data: result.data.map((item) => toTeacherListDto(item, locale)),
  }));
}
