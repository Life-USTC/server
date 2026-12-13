import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { toLocalizedCampusName } from "@/lib/academic-campus";
import { getPrisma } from "@/lib/db/prisma";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { getUserRlsTransactionClient } from "@/lib/db/rls-context";
import { toLocalizedNameDto } from "@/lib/localized-name";

type CourseOptionGroup = "educationLevels" | "categories" | "classTypes";
type NamedOption = {
  id: number;
  nameCn: string;
  nameEn: string | null;
};
type CourseOptionRow = NamedOption & { optionGroup: CourseOptionGroup };
const optionSelect = { id: true, nameCn: true, nameEn: true } as const;

// Keep Prisma's computed-field proxies out of SvelteKit page data and the cache.
function localizedOption(row: NamedOption, locale: AppLocale) {
  return { id: row.id, ...toLocalizedNameDto(row, locale) };
}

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
  const options: Record<
    CourseOptionGroup,
    ReturnType<typeof localizedOption>[]
  > = {
    educationLevels: [],
    categories: [],
    classTypes: [],
  };
  for (const row of rows) {
    options[row.optionGroup].push(localizedOption(row, locale));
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
          select: { ...optionSelect, jwId: true },
          where: { sections: { some: { retiredAt: null } } },
          orderBy: { nameCn: "asc" },
        }),
        prisma.department.findMany({
          select: optionSelect,
          where: { sections: { some: { retiredAt: null } } },
          orderBy: { nameCn: "asc" },
        }),
        prisma.courseCategory.findMany({
          select: optionSelect,
          where: {
            courses: { some: { sections: { some: { retiredAt: null } } } },
          },
          orderBy: { nameCn: "asc" },
        }),
        prisma.educationLevel.findMany({
          select: optionSelect,
          where: {
            courses: { some: { sections: { some: { retiredAt: null } } } },
          },
          orderBy: { nameCn: "asc" },
        }),
        prisma.classType.findMany({
          select: optionSelect,
          where: {
            courses: { some: { sections: { some: { retiredAt: null } } } },
          },
          orderBy: { nameCn: "asc" },
        }),
      ]);
      const localize = (row: NamedOption) => localizedOption(row, locale);
      return {
        campuses: campuses.map((campus) => ({
          id: campus.id,
          ...toLocalizedCampusName(campus, locale),
        })),
        categories: categories.map(localize),
        classTypes: classTypes.map(localize),
        departments: departments.map(localize),
        educationLevels: educationLevels.map(localize),
        semesters,
      };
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
          select: optionSelect,
          orderBy: { nameCn: "asc" },
        }),
        prisma.teacherTitle.findMany({
          where: { teachers: { some: {} } },
          select: optionSelect,
          orderBy: { nameCn: "asc" },
        }),
      ]);
      return { departments, teacherTitles };
    },
  );
}
