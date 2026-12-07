import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { entityNameSelect } from "@/features/section-detail/server/section-page-name-selects";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { getUserRlsTransactionClient } from "@/lib/db/rls-context";
import { toLoadData } from "@/lib/load-data-utils";
import { toLocalizedNameDto } from "@/lib/localized-name";

type CourseOptionGroup = "educationLevels" | "categories" | "classTypes";
type CourseOptionRow = {
  optionGroup: CourseOptionGroup;
  id: number;
  nameCn: string;
  nameEn: string | null;
};
type CourseOption = ReturnType<typeof toLocalizedNameDto> & { id: number };

const courseOptionsQuery = Prisma.sql`
  SELECT "optionGroup", "id", "nameCn", "nameEn"
  FROM (
    SELECT 'educationLevels' AS "optionGroup", "id", "nameCn", "nameEn"
    FROM "EducationLevel"
    UNION ALL
    SELECT 'categories', "id", "nameCn", "nameEn" FROM "CourseCategory"
    UNION ALL
    SELECT 'classTypes', "id", "nameCn", "nameEn" FROM "ClassType"
  ) AS options
  ORDER BY "optionGroup", "nameCn"
`;

async function readCourseFilterOptions(locale: AppLocale) {
  const rows = getUserRlsTransactionClient()
    ? await getPrisma(locale).$queryRaw<CourseOptionRow[]>(courseOptionsQuery)
    : await withRuntimeDatabaseAdapter("app", async (adapter) => {
        const result = await adapter.queryRaw({
          sql: courseOptionsQuery.text,
          args: [],
          argTypes: [],
        });
        return (
          result.rows as [CourseOptionGroup, number, string, string | null][]
        ).map(([optionGroup, id, nameCn, nameEn]) => ({
          optionGroup,
          id,
          nameCn,
          nameEn,
        }));
      });
  const options: Record<CourseOptionGroup, CourseOption[]> = {
    educationLevels: [],
    categories: [],
    classTypes: [],
  };
  for (const { optionGroup, id, nameCn, nameEn } of rows) {
    options[optionGroup].push({
      id,
      ...toLocalizedNameDto({ nameCn, nameEn }, locale),
    });
  }
  return options;
}

export function getCourseListFilterOptions(locale: AppLocale, origin: string) {
  return cachedCatalogRuntimeData(
    `catalog:courses-filter-options:${locale}`,
    "options-v3",
    origin,
    () => readCourseFilterOptions(locale),
    // The three small lookup tables can be read in one local round trip.
    { cacheInKv: false },
  );
}

export function getSectionListFilterOptions(locale: AppLocale, origin: string) {
  return cachedCatalogRuntimeData(
    `catalog:sections-filter-options:${locale}`,
    "options-v2",
    origin,
    async () => {
      const prisma = getPrisma(locale);
      const [
        semesters,
        campuses,
        departments,
        categories,
        educationLevels,
        classTypes,
      ] = await Promise.all([
        prisma.semester.findMany({
          select: { id: true, nameCn: true },
          take: 100,
          orderBy: { jwId: "desc" },
        }),
        prisma.campus.findMany({
          select: entityNameSelect,
          where: { sections: { some: { retiredAt: null } } },
          orderBy: { nameCn: "asc" },
        }),
        prisma.department.findMany({
          select: entityNameSelect,
          where: { sections: { some: { retiredAt: null } } },
          orderBy: { nameCn: "asc" },
        }),
        prisma.courseCategory.findMany({
          select: entityNameSelect,
          where: {
            courses: { some: { sections: { some: { retiredAt: null } } } },
          },
          orderBy: { nameCn: "asc" },
        }),
        prisma.educationLevel.findMany({
          select: entityNameSelect,
          where: {
            courses: { some: { sections: { some: { retiredAt: null } } } },
          },
          orderBy: { nameCn: "asc" },
        }),
        prisma.classType.findMany({
          select: entityNameSelect,
          where: {
            courses: { some: { sections: { some: { retiredAt: null } } } },
          },
          orderBy: { nameCn: "asc" },
        }),
      ]);
      return toLoadData({
        campuses,
        categories,
        classTypes,
        departments,
        educationLevels,
        semesters,
      });
    },
  );
}

export function getTeacherListFilterOptions(locale: AppLocale, origin: string) {
  return cachedCatalogRuntimeData(
    `catalog:teachers-filter-options:${locale}`,
    "options-v2",
    origin,
    async () => {
      const prisma = getPrisma(locale);
      const [departments, teacherTitles] = await Promise.all([
        prisma.department.findMany({
          where: { teachers: { some: {} } },
          select: { id: true, nameCn: true, nameEn: true },
          orderBy: { nameCn: "asc" },
        }),
        prisma.teacherTitle.findMany({
          where: { teachers: { some: {} } },
          select: { id: true, nameCn: true, nameEn: true },
          orderBy: { nameCn: "asc" },
        }),
      ]);
      return toLoadData({ departments, teacherTitles });
    },
  );
}
