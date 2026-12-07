import { Prisma } from "@/generated/prisma/client";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { getUserRlsTransactionClient } from "@/lib/db/rls-context";
import { toLocalizedNameDto } from "@/lib/localized-name";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import {
  sectionSummarySelect,
  teacherPublicListSelect,
} from "./academic-query-includes";
import {
  toSectionSummaryDto,
  toTeacherListDto,
} from "./academic-summary-dto-mappers";
import { cachedCatalogListRead } from "./catalog-list-cache";
import {
  buildCatalogTableQuery,
  type CatalogTableFilters,
  type CatalogTableKind,
} from "./catalog-table-query";

type TableListInput = {
  filters: CatalogTableFilters;
  locale?: AppLocale;
  pagination: { page: number; pageSize: number };
};

async function listTableRows<T extends { id: number }>(
  kind: Exclude<CatalogTableKind, "courses">,
  {
    filters: input,
    locale = DEFAULT_LOCALE,
    pagination: requested,
  }: TableListInput,
  readRows: (ids: number[], locale: AppLocale) => Promise<T[]>,
) {
  const { filters, id, from, where, orderBy } = buildCatalogTableQuery(
    kind,
    input,
  );
  const pagination = normalizePagination(requested);
  return cachedCatalogListRead({
    cacheInKv: !filters.search,
    filters,
    kind,
    locale,
    pagination,
    shape: "web-table-v1",
    load: async () => {
      const prisma = getPrisma(locale);
      // An empty out-of-range page still needs the exact total. A nonempty
      // short page (or an empty first page) proves it from the ordered IDs.
      const [page] = await prisma.$queryRaw<{ ids: number[]; total: bigint }[]>`
        WITH page AS MATERIALIZED (
          SELECT ARRAY(
            SELECT ${id} FROM ${from} WHERE ${where} ORDER BY ${orderBy}
            LIMIT ${pagination.pageSize} OFFSET ${pagination.skip}
          ) AS ids
        )
        SELECT ids, CASE
          WHEN cardinality(ids) < ${pagination.pageSize}
            AND (cardinality(ids) > 0 OR ${pagination.skip} = 0)
          THEN ${pagination.skip} + cardinality(ids)
          ELSE (SELECT COUNT(*) FROM ${from} WHERE ${where})
        END AS total FROM page
      `;
      const rows = page.ids.length ? await readRows(page.ids, locale) : [];
      const byId = new Map(rows.map((row) => [row.id, row]));
      const data = page.ids.flatMap((id) => {
        const row = byId.get(id);
        return row ? [row] : [];
      });
      return buildPaginatedResponse(
        data,
        pagination.page,
        pagination.pageSize,
        Number(page.total),
      );
    },
  });
}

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

export function listTeacherTableSummaries(input: TableListInput) {
  return listTableRows("teachers", input, async (ids, locale) => {
    const rows = await getPrisma(locale).teacher.findMany({
      where: { id: { in: ids } },
      select: teacherPublicListSelect,
    });
    return rows.map((row) => toTeacherListDto(row, locale));
  });
}

export function listSectionTableSummaries(input: TableListInput) {
  return listTableRows("sections", input, async (ids, locale) => {
    const rows = await getPrisma(locale).section.findMany({
      where: { id: { in: ids } },
      select: sectionSummarySelect,
    });
    return rows.map((row) => toSectionSummaryDto(row, locale));
  });
}
