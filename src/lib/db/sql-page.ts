import { Prisma } from "@/generated/prisma/client";
import type { normalizePagination } from "@/lib/pagination";

type Page = Pick<ReturnType<typeof normalizePagination>, "pageSize" | "skip">;
export type RowRange = Page | { limit: number } | "all";

/**
 * Count the same candidates we page, before joining display relations.
 * A nonempty short page proves its own total. An empty page after an offset
 * still needs the real count. Keep the second scan behind CASE so PostgreSQL
 * can skip it, and leave eligible inline for ordered index scans.
 *
 * Pass a unique order on alias p and reuse it in the final projection.
 */
export function countedPageSql(
  eligible: Prisma.Sql,
  orderBy: Prisma.Sql,
  range: RowRange,
) {
  // Calendar windows and section lists already constrain the candidates.
  // When taking all matches, only the final projection needs to sort.
  if (range === "all" || "limit" in range) {
    const rows =
      range === "all"
        ? eligible
        : Prisma.sql`SELECT p.* FROM (${eligible}) p ORDER BY ${orderBy} LIMIT ${range.limit}`;
    return Prisma.sql`
      WITH page_rows AS MATERIALIZED (${rows}),
        page_total AS (SELECT count(*) AS total FROM page_rows)
    `;
  }
  const { pageSize, skip } = range;
  return Prisma.sql`
    WITH eligible AS NOT MATERIALIZED (${eligible}),
    page_rows AS MATERIALIZED (
      SELECT p.* FROM eligible p ORDER BY ${orderBy}
      LIMIT ${pageSize} OFFSET ${skip}
    ), page_total AS (
      SELECT CASE
        WHEN count(*) < ${pageSize} AND (${skip} = 0 OR count(*) > 0)
          THEN ${skip} + count(*)
        ELSE (SELECT count(*) FROM eligible)
      END AS total
      FROM page_rows
    )
  `;
}

// A missing row carries the total on an empty or out-of-range page.
export type PageRow<
  T extends Record<Key, number | string>,
  Key extends PropertyKey = "id",
> = {
  total: bigint;
} & (T | Record<Key, null>);

export function selectPageSql(
  eligible: Prisma.Sql,
  orderBy: Prisma.Sql,
  page: Page,
) {
  return Prisma.sql`
    ${countedPageSql(eligible, orderBy, page)}
    SELECT page_total.total, p.* FROM page_total
    LEFT JOIN page_rows p ON true
    ORDER BY ${orderBy}
  `;
}
