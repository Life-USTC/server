import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { toLocalizedCampusName } from "@/lib/academic-campus";
import { prisma } from "@/lib/db/prisma";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { getUserRlsTransactionClient } from "@/lib/db/rls-context";
import { prismaStatement } from "@/lib/db/typed-statement";
import { toLocalizedNameDto } from "@/lib/localized-name";

type CourseOptionGroup = "educationLevels" | "categories" | "classTypes";
type NamedOption = {
  id: number;
  nameCn: string;
  nameEn: string | null;
};
type CourseOptionRow = NamedOption & { optionGroup: CourseOptionGroup };
type SectionOptions = {
  semesters: Pick<NamedOption, "id" | "nameCn">[];
  campuses: (NamedOption & { jwId: number })[];
  departments: NamedOption[];
  categories: NamedOption[];
  educationLevels: NamedOption[];
  classTypes: NamedOption[];
};

// Each small lookup keeps its own existence test and order. A cold cache
// needs just one snapshot without a cross product of independent options.
function optionsArray(query: Prisma.Sql) {
  return Prisma.sql`(SELECT coalesce(json_agg(o), '[]') FROM (${query}) o)`;
}

function activeCourseOptions(table: Prisma.Sql, key: Prisma.Sql) {
  return optionsArray(Prisma.sql`
    SELECT o.id, o."nameCn", o."nameEn" FROM ${table} o
    WHERE EXISTS (
      SELECT 1 FROM "Course" c JOIN "Section" s ON s."courseId" = c.id
      WHERE ${key} = o.id AND s."retiredAt" IS NULL
    ) ORDER BY o."nameCn"`);
}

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
    ? await prisma.$queryRaw<CourseOptionRow[]>(courseOptionsQuery)
    : await withRuntimeDatabaseAdapter("app", async (adapter) => {
        const result = await adapter.queryRaw(
          prismaStatement(courseOptionsQuery),
        );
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
  );
}

export function getSectionListFilterOptions(locale: AppLocale, origin: string) {
  return cachedCatalogRuntimeData(
    `catalog:sections-filter-options:${locale}`,
    "options-v2",
    origin,
    async () => {
      const [options] = await prisma.$queryRaw<SectionOptions[]>`
        SELECT
          ${optionsArray(Prisma.sql`
            SELECT id, "nameCn" FROM "Semester" ORDER BY "jwId" DESC LIMIT 100
          `)} AS semesters,
          ${optionsArray(Prisma.sql`
            SELECT id, "nameCn", "nameEn", "jwId" FROM "Campus" o
            WHERE EXISTS (SELECT 1 FROM "Section" s WHERE s."campusId" = o.id AND s."retiredAt" IS NULL)
            ORDER BY "nameCn"
          `)} AS campuses,
          ${optionsArray(Prisma.sql`
            SELECT id, "nameCn", "nameEn" FROM "Department" o
            WHERE EXISTS (SELECT 1 FROM "Section" s WHERE s."openDepartmentId" = o.id AND s."retiredAt" IS NULL)
            ORDER BY "nameCn"
          `)} AS departments,
          ${activeCourseOptions(Prisma.sql`"CourseCategory"`, Prisma.sql`c."categoryId"`)} AS categories,
          ${activeCourseOptions(Prisma.sql`"EducationLevel"`, Prisma.sql`c."educationLevelId"`)} AS "educationLevels",
          ${activeCourseOptions(Prisma.sql`"ClassType"`, Prisma.sql`c."classTypeId"`)} AS "classTypes"`;
      const {
        semesters,
        campuses,
        departments,
        categories,
        educationLevels,
        classTypes,
      } = options;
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
      const [options] = await prisma.$queryRaw<
        { departments: NamedOption[]; teacherTitles: NamedOption[] }[]
      >`
        SELECT
          ${optionsArray(Prisma.sql`
            SELECT id, "nameCn", "nameEn" FROM "Department" o
            WHERE EXISTS (SELECT 1 FROM "Teacher" t WHERE t."departmentId" = o.id)
            ORDER BY "nameCn"
          `)} AS departments,
          ${optionsArray(Prisma.sql`
            SELECT id, "nameCn", "nameEn" FROM "TeacherTitle" o
            WHERE EXISTS (SELECT 1 FROM "Teacher" t WHERE t."teacherTitleId" = o.id)
            ORDER BY "nameCn"
          `)} AS "teacherTitles"`;
      return options;
    },
  );
}
