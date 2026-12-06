import { localizedNameSelect } from "@/features/section-detail/server/section-page-name-selects";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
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
  kind: CatalogTableKind,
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

export function listCourseTableSummaries(input: TableListInput) {
  const { locale = DEFAULT_LOCALE } = input;
  const pagination = normalizePagination(input.pagination);
  const { filters, id, from, where, orderBy } = buildCatalogTableQuery(
    "courses",
    input.filters,
  );
  return cachedCatalogListRead({
    filters,
    kind: "courses",
    locale,
    pagination,
    shape: "web-course-window",
    load: async () => {
      const prisma = getPrisma(locale);
      const keys = await prisma.$queryRaw<
        { id: number }[]
      >`SELECT ${id} AS id FROM ${from} WHERE ${where} ORDER BY ${orderBy} LIMIT ${pagination.pageSize + 1} OFFSET ${pagination.skip}`;
      const ids = keys.slice(0, pagination.pageSize).map((row) => row.id);

      const rows = ids.length
        ? await prisma.course.findMany({
            where: { id: { in: ids } },
            select: {
              id: true,
              jwId: true,
              code: true,
              ...localizedNameSelect,
              category: { select: localizedNameSelect },
              classType: { select: localizedNameSelect },
              educationLevel: { select: localizedNameSelect },
            },
          })
        : [];
      const byId = new Map(rows.map((row) => [row.id, row]));
      return {
        data: ids.flatMap((id) => byId.get(id) ?? []),
        pagination: {
          page: pagination.page,
          pageSize: pagination.pageSize,
          hasNextPage: keys.length > pagination.pageSize,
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
