import { Prisma } from "@/generated/prisma/client";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { getUserRlsTransactionClient } from "@/lib/db/rls-context";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { normalizePagination } from "@/lib/pagination";
import { cachedCatalogListRead } from "./catalog-list-cache";
import {
  buildCatalogTableQuery,
  type CatalogTableFilters,
} from "./catalog-table-query";
import { listSectionSummaries } from "./section-summary-read-model";
import { listTeacherSummaries } from "./teacher-summary-read-model";

type TableListInput = {
  filters: CatalogTableFilters;
  locale?: AppLocale;
  pagination: { page: number; pageSize: number };
};

type CourseWindowRow = {
  id: number;
  jwId: number;
  code: string;
  nameCn: string;
  nameEn: string | null;
  categoryCn: string | null;
  categoryEn: string | null;
  classTypeCn: string | null;
  classTypeEn: string | null;
  educationLevelCn: string | null;
  educationLevelEn: string | null;
};

async function readCourseWindow(query: Prisma.Sql): Promise<CourseWindowRow[]> {
  const tx = getUserRlsTransactionClient();
  if (tx) return tx.$queryRaw<CourseWindowRow[]>(query);

  return withRuntimeDatabaseAdapter("app", async (adapter) => {
    const { columnNames, rows } = await adapter.queryRaw({
      sql: query.text,
      args: query.values,
      argTypes: query.values.map((value) => ({
        scalarType: typeof value === "number" ? "int" : "string",
        arity: "scalar",
      })),
    });
    return rows.map(
      (row) =>
        Object.fromEntries(
          columnNames.map((column, index) => [column, row[index]]),
        ) as CourseWindowRow,
    );
  });
}

function courseWindowLabel(
  nameCn: string | null,
  nameEn: string | null,
  locale: AppLocale,
) {
  return nameCn === null
    ? null
    : toLocalizedNameDto({ nameCn, nameEn }, locale);
}

export function listCourseTableSummaries(input: TableListInput) {
  const { locale = DEFAULT_LOCALE } = input;
  const pagination = normalizePagination(input.pagination);
  const { filters, from, where, orderBy } = buildCatalogTableQuery(
    "courses",
    input.filters,
  );
  return cachedCatalogListRead({
    // Search terms rarely repeat across regions, and the bounded query is cheap.
    cacheInKv: !filters.search,
    filters,
    kind: "courses",
    locale,
    pagination,
    shape: "web-course-window",
    load: async () => {
      // Limit the ordered course window before looking up optional labels.
      const rows = await readCourseWindow(Prisma.sql`
        SELECT "c"."id", "c"."jwId", "c"."code", "c"."nameCn", "c"."nameEn",
          "g"."nameCn" AS "categoryCn", "g"."nameEn" AS "categoryEn",
          "l"."nameCn" AS "classTypeCn", "l"."nameEn" AS "classTypeEn",
          "e"."nameCn" AS "educationLevelCn", "e"."nameEn" AS "educationLevelEn"
        FROM (
          SELECT "c"."id", "c"."jwId", "c"."code", "c"."nameCn", "c"."nameEn",
            "c"."categoryId", "c"."classTypeId", "c"."educationLevelId"
          FROM ${from} WHERE ${where} ORDER BY ${orderBy}
          LIMIT ${pagination.pageSize + 1} OFFSET ${pagination.skip}
        ) AS "c"
        LEFT JOIN "CourseCategory" AS "g" ON "g"."id" = "c"."categoryId"
        LEFT JOIN "ClassType" AS "l" ON "l"."id" = "c"."classTypeId"
        LEFT JOIN "EducationLevel" AS "e" ON "e"."id" = "c"."educationLevelId"
        ORDER BY ${orderBy}
      `);
      return {
        data: rows.slice(0, pagination.pageSize).map((row) => ({
          id: row.id,
          jwId: row.jwId,
          code: row.code,
          ...toLocalizedNameDto(row, locale),
          category: courseWindowLabel(row.categoryCn, row.categoryEn, locale),
          classType: courseWindowLabel(
            row.classTypeCn,
            row.classTypeEn,
            locale,
          ),
          educationLevel: courseWindowLabel(
            row.educationLevelCn,
            row.educationLevelEn,
            locale,
          ),
        })),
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
