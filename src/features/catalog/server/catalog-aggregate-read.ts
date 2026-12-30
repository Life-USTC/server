import { Prisma } from "@/generated/prisma/client";
import { pageTotalSql } from "@/lib/db/sql-page";
import type { normalizePagination } from "@/lib/pagination";
import {
  buildCatalogTableQuery,
  type CatalogTableKind,
} from "./catalog-table-query";

type TableListInput = {
  joinedSectionIds?: number[];
  filters: Record<string, string | number | number[] | null | undefined>;
};

// Keep the ordered IDs and the exact total in one statement. Callers can
// join the page directly to its public display fields.
export function catalogIdPageSql(
  kind: CatalogTableKind,
  { filters: input, joinedSectionIds }: TableListInput,
  pagination: ReturnType<typeof normalizePagination>,
) {
  const filters = Object.fromEntries(
    Object.entries(input)
      .filter(([, value]) => value != null)
      .map(([key, value]) => [key, String(value)]),
  );
  return orderedCatalogIdsSql(
    buildCatalogTableQuery(kind, filters, joinedSectionIds),
    pagination,
  );
}

type OrderedSelection = {
  id: Prisma.Sql;
  from: Prisma.Sql;
  where: Prisma.Sql;
  orderBy: Prisma.Sql;
  singlePass?: boolean;
};

export function orderedCatalogIdsSql(
  { id, from, where, orderBy, singlePass }: OrderedSelection,
  pagination: ReturnType<typeof normalizePagination>,
) {
  const eligible = Prisma.sql`FROM ${from} WHERE ${where}`;
  // Reuse the relation scan for the page and exact total. Only keep the
  // selected IDs. Simpler predicates can stop early on an ordered index.
  if (singlePass) {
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
