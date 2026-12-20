import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { prisma } from "@/lib/db/prisma";
import { pageTotalSql } from "@/lib/db/sql-page";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import {
  buildCatalogTableQuery,
  type CatalogTableKind,
} from "./catalog-table-query";

type TableListInput = {
  joinedSectionIds?: number[];
  filters: Record<string, string | number | number[] | null | undefined>;
  locale?: AppLocale;
  pagination: { page: number; pageSize: number };
};

// Keep the ordered IDs and the exact total in one statement. Callers can
// join the page directly to its public display fields.
export function catalogIdPageSql(
  kind: CatalogTableKind,
  {
    filters: input,
    joinedSectionIds,
  }: Pick<TableListInput, "filters" | "joinedSectionIds">,
  pagination: ReturnType<typeof normalizePagination>,
) {
  const filters = Object.fromEntries(
    Object.entries(input)
      .filter(([, value]) => value != null)
      .map(([key, value]) => [key, String(value)]),
  );
  const { id, from, where, orderBy } = buildCatalogTableQuery(
    kind,
    filters,
    joinedSectionIds,
  );
  const eligible = Prisma.sql`FROM ${from} WHERE ${where}`;
  // Reuse the relation scan for the page and exact total. Only keep the
  // selected IDs. Simpler predicates can stop early on an ordered index.
  const relatedTeachers =
    kind === "teachers" &&
    (filters.sectionCount !== undefined ||
      Object.keys(filters).some((key) => key.startsWith("sections.")));
  if (
    relatedTeachers ||
    (kind === "sections" && (filters.teacherId || filters.teacherCode))
  ) {
    return Prisma.sql`
      SELECT coalesce(array_agg(id ORDER BY position) FILTER (
               WHERE position > ${pagination.skip} AND position <= ${pagination.skip + pagination.pageSize}
             ), '{}') AS ids, count(*) AS total
      FROM (
        SELECT ${id}, row_number() OVER (ORDER BY ${orderBy}) AS position ${eligible}
      ) matches`;
  }
  const total = pageTotalSql(
    pagination,
    Prisma.sql`cardinality(ids)`,
    Prisma.sql`SELECT count(*) ${eligible}`,
  );
  return Prisma.sql`
    WITH page AS MATERIALIZED (
      SELECT ARRAY(
        SELECT ${id} ${eligible} ORDER BY ${orderBy}
        LIMIT ${pagination.pageSize} OFFSET ${pagination.skip}
      ) AS ids
    )
    SELECT ids, ${total} AS total FROM page
  `;
}

/** Compatibility for relation-count predicates unsupported by Prisma WhereInput. */
export async function readAggregateFilteredCatalogRows<
  T extends { id: number },
>(
  kind: CatalogTableKind,
  input: TableListInput,
  readRows: (ids: number[], locale: AppLocale) => Promise<T[]>,
) {
  const { locale = DEFAULT_LOCALE } = input;
  const pagination = normalizePagination(input.pagination);
  const [page] = await prisma.$queryRaw<{ ids: number[]; total: bigint }[]>(
    catalogIdPageSql(kind, input, pagination),
  );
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
}
