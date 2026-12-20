import { Prisma } from "@/generated/prisma/client";
import {
  buildPaginatedResponse,
  type normalizePagination,
} from "@/lib/pagination";

type Page = Pick<ReturnType<typeof normalizePagination>, "pageSize" | "skip">;
export type RowRange =
  | (Page & { aggregates?: Prisma.Sql })
  | { limit: number }
  | "all";

/**
 * A short page proves the total unless it is empty after an offset.
 * Keep the full count behind CASE so PostgreSQL can skip the second scan.
 * Bind the first-page test as a boolean. Comparing an untyped offset with
 * zero would infer int4 even though OFFSET accepts bigint.
 */
export function pageTotalSql(
  { pageSize, skip }: Page,
  returned: Prisma.Sql,
  recount: Prisma.Sql,
) {
  return Prisma.sql`CASE
    WHEN ${returned} < ${pageSize} AND (${skip === 0} OR ${returned} > 0)
      THEN ${skip}::bigint + ${returned}
    ELSE (${recount})
  END`;
}

/**
 * Page the candidates before joining display relations. Leave eligible
 * inline for ordered index scans. Pass a unique order on alias p and reuse
 * it in the final projection. Additional aggregates, when requested, cover
 * all eligible rows and share a single scan with the exact total.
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
  const total = pageTotalSql(
    range,
    Prisma.sql`count(*)`,
    Prisma.sql`SELECT count(*) FROM eligible`,
  );
  const totals = range.aggregates
    ? Prisma.sql`SELECT count(*) AS total, ${range.aggregates} FROM eligible`
    : Prisma.sql`SELECT ${total} AS total FROM page_rows`;
  return Prisma.sql`
    WITH eligible AS NOT MATERIALIZED (${eligible}),
    page_rows AS MATERIALIZED (
      SELECT p.* FROM eligible p ORDER BY ${orderBy}
      LIMIT ${range.pageSize} OFFSET ${range.skip}
    ), page_total AS (${totals})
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

/** Counted pages always return the total. The null key marks the one
 * placeholder row for an empty page. Strip the bigint before projecting
 * items so it can't leak into an API response via object spread. */
export function mapSqlPage<
  Key extends string,
  Row extends Record<Key, number | string>,
  Item,
>(rows: readonly PageRow<Row, Key>[], key: Key, project: (row: Row) => Item) {
  const isItem = (item: Record<string, unknown>): item is Row =>
    item[key] != null;
  const data: Item[] = [];
  for (const { total: _, ...item } of rows) {
    if (isItem(item)) data.push(project(item));
  }
  return { data, total: Number(rows[0].total) };
}

export function buildSqlPageResponse<
  Key extends string,
  Row extends Record<Key, number | string>,
  Item,
>(
  rows: readonly PageRow<Row, Key>[],
  key: Key,
  {
    page,
    pageSize,
  }: Pick<ReturnType<typeof normalizePagination>, "page" | "pageSize">,
  project: (row: Row) => Item,
) {
  const { data, total } = mapSqlPage(rows, key, project);
  return buildPaginatedResponse(data, page, pageSize, total);
}
