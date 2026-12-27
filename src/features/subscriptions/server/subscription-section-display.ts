import { toCampusDto } from "@/features/catalog/server/academic-summary-dto-mappers";
import {
  type CalendarSection,
  restoreSectionDates,
  sectionRowsSql,
} from "@/features/catalog/server/section-course-sql";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { toLocalizedNameDto } from "@/lib/localized-name";

export type {
  CalendarSection,
  RawSection,
} from "@/features/catalog/server/section-course-sql";

export function restoreSection<T extends CalendarSection>(
  raw: T,
  locale: AppLocale,
) {
  const { course, ...section } = restoreSectionDates(raw);
  function named<T extends { nameCn: string; nameEn: string | null }>(
    row: T | null,
  ) {
    return row && { ...row, ...toLocalizedNameDto(row, locale) };
  }
  return {
    ...section,
    course: {
      ...course,
      ...toLocalizedNameDto(course, locale),
      educationLevel: named(course.educationLevel),
      category: named(course.category),
      classify: named(course.classify),
      classType: named(course.classType),
      gradation: named(course.gradation),
      type: named(course.type),
    },
    campus: toCampusDto(section.campus, locale),
    openDepartment: named(section.openDepartment),
    examMode: named(section.examMode),
    teachLanguage: named(section.teachLanguage),
  };
}

// Repeated meetings and exams share section display data.
const pageSectionIds = Prisma.sql`SELECT DISTINCT "sectionId" FROM page_rows`;
export const pageSectionsSql = sectionRowsSql(pageSectionIds);
export const compactPageSectionsSql = sectionRowsSql(pageSectionIds, "compact");
