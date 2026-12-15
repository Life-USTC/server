import {
  extractSectionCodeTokens,
  sectionCodeSchema,
} from "@/features/catalog/lib/section-code-schema";
import {
  catalogCodeFilter,
  catalogCodeKey,
} from "@/features/catalog/server/section-code-filter";
import { SECTION_SUMMARY_DEFAULT_ORDER_BY } from "@/features/catalog/server/section-summary-read-model";
import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { ilike, searchTerms } from "@/lib/query-filter-helpers";

function buildGlobalCourseSearchWhere(
  query: string,
): Prisma.CourseWhereInput | undefined {
  const terms = searchTerms(query);
  return terms.length > 0
    ? {
        AND: terms.map((term) => ({
          OR: [
            { nameCn: ilike(term) },
            { nameEn: ilike(term) },
            { code: ilike(term) },
          ],
        })),
      }
    : undefined;
}

function buildGlobalSectionSearchWhere(
  query: string,
): Prisma.SectionWhereInput {
  return {
    retiredAt: null,
    AND: searchTerms(query).map((term) => ({
      OR: [
        {
          course: {
            OR: [
              { nameCn: ilike(term) },
              { nameEn: ilike(term) },
              { code: ilike(term) },
            ],
          },
        },
        { code: ilike(term) },
        {
          teachers: {
            some: {
              OR: [
                { nameCn: ilike(term) },
                { nameEn: ilike(term) },
                { code: ilike(term) },
              ],
            },
          },
        },
      ],
    })),
  };
}

function buildGlobalTeacherSearchWhere(
  query: string,
): Prisma.TeacherWhereInput | undefined {
  const terms = searchTerms(query);
  return terms.length > 0
    ? {
        AND: terms.map((term) => ({
          OR: [
            { nameCn: ilike(term) },
            { nameEn: ilike(term) },
            { code: ilike(term) },
          ],
        })),
      }
    : undefined;
}

export async function searchCoursesForGlobal(
  query: string,
  locale: AppLocale,
  limit: number,
) {
  return getPrisma(locale).course.findMany({
    where: buildGlobalCourseSearchWhere(query),
    orderBy: [{ code: "asc" }, { jwId: "asc" }],
    select: {
      code: true,
      jwId: true,
      nameCn: true,
      namePrimary: true,
    },
    take: limit,
  });
}

export async function searchSectionsForGlobal(
  query: string,
  locale: AppLocale,
  limit: number,
) {
  const sections = getPrisma(locale).section;
  const options = {
    orderBy: SECTION_SUMMARY_DEFAULT_ORDER_BY,
    select: {
      code: true,
      jwId: true,
      campus: {
        select: {
          nameCn: true,
          namePrimary: true,
        },
      },
      course: {
        select: {
          code: true,
          nameCn: true,
          namePrimary: true,
        },
      },
      semester: {
        select: {
          nameCn: true,
        },
      },
      teachers: {
        select: {
          nameCn: true,
          namePrimary: true,
        },
        orderBy: { nameCn: "asc" },
        take: 4,
      },
    },
    take: limit,
  } as const;
  const matches = await sections.findMany({
    ...options,
    where: buildGlobalSectionSearchWhere(query),
  });

  const code = sectionCodeSchema.safeParse(query);
  if (!code.success) return matches;
  const key = catalogCodeKey(code.data);
  if (!extractSectionCodeTokens(key).includes(key)) return matches;

  const exact = matches.find((section) => catalogCodeKey(section.code) === key);
  if (exact === matches[0]) return matches;
  if (exact) {
    return [exact, ...matches.filter((section) => section.jwId !== exact.jwId)];
  }
  if (matches.length < limit) return matches;

  // A full page of partial matches can hide an older exact section.
  const [exactSection] = await sections.findMany({
    ...options,
    where: { code: catalogCodeFilter([code.data]), retiredAt: null },
    take: 1,
  });
  return exactSection
    ? [exactSection, ...matches.slice(0, limit - 1)]
    : matches;
}

export async function searchTeachersForGlobal(
  query: string,
  locale: AppLocale,
  limit: number,
) {
  return getPrisma(locale).teacher.findMany({
    where: buildGlobalTeacherSearchWhere(query),
    orderBy: { nameCn: "asc" },
    select: {
      code: true,
      id: true,
      nameCn: true,
      namePrimary: true,
      department: {
        select: {
          nameCn: true,
          namePrimary: true,
        },
      },
    },
    take: limit,
  });
}
