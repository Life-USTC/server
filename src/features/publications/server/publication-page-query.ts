import { Prisma } from "@/generated/prisma/client";
import { publicationLimit } from "@/lib/db/sql-literals";
import {
  publicationRelations,
  publicationSource,
  publicationSummary,
} from "./publication-public-projection";
import type {
  PublicationReadFilters,
  PublicationReadPagination,
} from "./publication-public-types";
import {
  publicationSourcePredicates,
  publicPublicationWhereSql,
  visibleCandidateSql,
} from "./publication-public-visibility";
import {
  matchOrder,
  publicationCategory,
  publicationMatches,
  type RankedFilters,
} from "./publication-ranking-query";

// Counts include all sources, even those excluded from the source directory.
// Use the same source filters for the total and for the ordered index scan.
function chronologicalPage(
  filters: PublicationReadFilters,
  { pageSize, skip }: PublicationReadPagination,
) {
  const { type } = filters;
  const { ids, level } = publicationSourcePredicates(filters);
  const scope = filters.organizationLevel?.length
    ? Prisma.sql`${ids} AND p."sourceId" = ANY(ARRAY(
        SELECT s.id FROM "PublicationSource" s WHERE ${level}
      ))`
    : ids;
  const count =
    type === "news"
      ? Prisma.sql`news`
      : type === "notice"
        ? Prisma.sql`total - news`
        : Prisma.sql`total`;
  const limit = publicationLimit(pageSize, 50);
  const sources =
    skip && (filters.source?.length || filters.organizationLevel?.length)
      ? Prisma.sql`coalesce(array_agg(p."sourceId"), '{}'::text[])`
      : Prisma.sql`NULL::text[]`;
  // Only use the function for offsets. A direct first-page scan can stop
  // before sorting all rows of a selective source.
  const slice = skip
    ? Prisma.sql`
      public.visible_publication_slice(
        ${type ?? null}::"PublicationType", b.sources,
        least(${skip}::numeric, b.total)::bigint, ${limit}, b.total
      )`
    : Prisma.sql`(
      SELECT p.id, p."publishedAt", p."lastSeenAt"
      FROM "Publication" p
      WHERE b.total > 0 AND ${visibleCandidateSql({ type })} AND ${scope}
      ORDER BY p."publishedAt" DESC NULLS LAST, p."lastSeenAt" DESC, p.id
      LIMIT ${limit})`;
  return Prisma.sql`
    WITH bounds AS (
      SELECT coalesce(sum(${count}), 0)::bigint AS total, ${sources} AS sources
      FROM public.visible_publication_counts() p WHERE ${scope}
    ), page AS (
      SELECT m.*, 1::bigint AS "groupSize", 0 AS relevance
      FROM bounds b CROSS JOIN LATERAL ${slice} m
    )`;
}

function publicationPage(
  filters: RankedFilters,
  pagination: PublicationReadPagination,
) {
  const { pageSize, skip } = pagination;
  const category = filters.query
    ? publicationCategory(filters.query)
    : undefined;
  const type = filters.type ?? category;
  const chronological = (!filters.query || category) && !filters.keyword;
  if (chronological && !filters.fold) {
    return chronologicalPage({ ...filters, type }, pagination);
  }
  const slice = Prisma.sql`
    SELECT * FROM matches m ORDER BY ${matchOrder}
    LIMIT ${publicationLimit(pageSize, 50)} ${skip ? Prisma.sql`OFFSET ${skip}` : Prisma.empty}`;
  if (
    chronological &&
    !filters.source?.length &&
    !filters.organizationLevel?.length &&
    skip === 0
  ) {
    // All scores tie. Count groups by Shanghai day and rank only whole days
    // that could reach this page. A group guarantees a dated representative
    // only when every copy is dated. No cutoff means rank the full archive.
    const titles = Prisma.sql`count(DISTINCT p."normalizedTitle" COLLATE "C")`;
    const candidates = Prisma.sql`
      AND p."publishedDateShanghai" >= (SELECT coalesce(cutoff, '-infinity'::date) FROM bounds)`;
    return Prisma.sql`
      WITH days AS (
        SELECT p."publishedDateShanghai" AS day, ${titles} AS groups,
               ${titles} FILTER (WHERE p."publishedAt" IS NULL) AS undated
        FROM "Publication" p
        WHERE ${visibleCandidateSql({ type })}
        GROUP BY p."publishedDateShanghai"
      ), coverage AS (
        SELECT day, groups, sum(groups - undated) OVER (ORDER BY day DESC) AS guaranteed
        FROM days
      ), bounds AS (
        SELECT coalesce(sum(groups), 0)::bigint AS total,
               max(day) FILTER (WHERE guaranteed >= ${pageSize}) AS cutoff
        FROM coverage
      ), page AS (
        ${publicationMatches({ type, fold: true }, candidates)}
        ${slice}
      )`;
  }
  return Prisma.sql`
    ${publicationMatches(filters)},
    page AS (${slice}), bounds AS (
      SELECT CASE
        WHEN count(*) < ${pageSize} AND (count(*) > 0 OR ${skip === 0})
          THEN ${skip} + count(*)
        ELSE (SELECT count(*) FROM matches)
      END AS total FROM page
    )`;
}

// A plain first Web page cannot overflow and needs only one lookahead row.
// Keep sparse filters on the counted path: a small limit can otherwise drive
// a lookup for every article when a topic has few or no matches.
function firstPublicationPage(
  filters: PublicationReadFilters,
  pageSize: number,
) {
  return Prisma.sql`
    ${publicationMatches(filters)}, prefix AS (
      SELECT * FROM matches m ORDER BY ${matchOrder}
      LIMIT ${publicationLimit(pageSize + 1, 51)}
    ), page AS (
      SELECT * FROM prefix m ORDER BY ${matchOrder}
      LIMIT ${publicationLimit(pageSize, 50)}
    ), bounds AS (SELECT count(*) AS total FROM prefix)`;
}

// Keep bounds, page and selected fields in one statement snapshot. A slow
// ranking pass must not leave a second read on an expired transaction.
export function publicationPageQuery(
  filters: RankedFilters,
  pagination: PublicationReadPagination,
  view: "preview" | "summary",
) {
  const page =
    view === "preview" &&
    !pagination.skip &&
    !filters.query &&
    !filters.fold &&
    !filters.keyword &&
    !filters.source?.length &&
    !filters.organizationLevel?.length
      ? firstPublicationPage(filters, pagination.pageSize)
      : publicationPage(filters, pagination);
  const fields =
    view === "summary"
      ? publicationSummary
      : Prisma.sql`
    p.id, cr.id AS "revisionId", p."publicationType", coalesce(a.topics, '{}'::text[]) AS topics,
    ${publicationSource} AS source, cr.title, cr.summary, cr."publishedAt", cr."updatedAtSource"`;
  return Prisma.sql`
    ${page}
    SELECT bounds.total, m."groupSize", ${fields}
    FROM bounds
    LEFT JOIN (
      page m JOIN "Publication" p ON p.id = m.id
      ${publicationRelations}
    ) ON true
    ORDER BY ${matchOrder}`;
}

export function latestHeadlineQuery(
  limit: number,
  source?: string[],
  type?: PublicationReadFilters["type"],
) {
  return Prisma.sql`
    SELECT p.id, p."publicationType", s.name AS "sourceName", cr.title, cr."publishedAt"
    FROM "Publication" p
    JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
    JOIN "PublicationSource" s ON s.id = p."sourceId"
    WHERE ${publicPublicationWhereSql({ source, type })}
    ORDER BY p."publishedAt" DESC NULLS LAST, p."lastSeenAt" DESC, p.id
    LIMIT ${publicationLimit(limit, 20)}`;
}
