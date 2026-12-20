import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { prisma } from "@/lib/db/prisma";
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

/** Compatibility for relation-count predicates unsupported by Prisma WhereInput. */
export async function readAggregateFilteredCatalogRows<
  T extends { id: number },
>(
  kind: CatalogTableKind,
  {
    filters: input,
    joinedSectionIds,
    locale = DEFAULT_LOCALE,
    pagination: requested,
  }: TableListInput,
  readRows: (ids: number[], locale: AppLocale) => Promise<T[]>,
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
  const pagination = normalizePagination(requested);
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
}
