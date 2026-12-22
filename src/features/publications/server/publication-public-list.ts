import { publicationQuery } from "@/features/publications/lib/publication-query";
import { PUBLICATION_SOURCE_UNIVERSITY_LEVEL } from "@/features/publications/lib/publication-source-levels";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { publicationLimit } from "@/lib/db/sql-literals";
import { observeDatabaseOperation } from "@/lib/metrics/database-operation";
import { normalizePagination, type PaginationInput } from "@/lib/pagination";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import {
  type RelatedRevision,
  relatedRevisions,
} from "./publication-embeddings";
import {
  mapPublication,
  publicationRelations,
  publicationSource,
  publicationSummary,
  type SummaryRow,
} from "./publication-public-projection";
import type {
  PublicationReadFilters,
  PublicationReadPagination,
  PublicPublicationList,
  PublicPublicationSource,
} from "./publication-public-types";
import {
  publicationSourcePredicates,
  publicPublicationWhere,
  publicPublicationWhereSql,
  visibleCandidateSql,
} from "./publication-public-visibility";
import { publicationSearch, semanticConstraints } from "./publication-search";
import { publicationListSummary } from "./publication-summary";

function normalizePublicationPagination(input: PaginationInput = {}) {
  return normalizePagination({
    ...input,
    defaultPage: 1,
    defaultPageSize: 20,
    maxPageSize: 50,
  });
}

type RankedFilters = PublicationReadFilters & {
  related?: RelatedRevision[];
  lexicalIds?: string[];
};

// Start both retrievals together. Transfer only immutable revision IDs.
// For broad searches leave the full set in Postgres instead of sending an
// unbounded array through the Worker or truncating later pages.
const candidateLimit = 1000;
async function withRelatedPublications<T>(
  filters: PublicationReadFilters,
  read: (filters: RankedFilters) => Promise<T>,
) {
  const { query } = filters;
  if (!query || filters.keyword || publicationCategory(query))
    return read(filters);
  const semantic = relatedRevisions(query);
  if (!semantic) return read(filters);
  const [rows, related] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`
      SELECT p."currentRevisionId" AS id FROM "Publication" p
      JOIN "PublicationSource" s ON s.id=p."sourceId"
      WHERE ${visibleCandidateSql(filters)} AND ${publicationSearch(filters).condition}
      LIMIT ${candidateLimit + 1}`,
    semantic,
  ]);
  const lexicalIds =
    rows.length > candidateLimit ? undefined : rows.map((row) => row.id);
  return read({
    ...filters,
    lexicalIds,
    related: related?.length ? related : undefined,
  });
}

// Use the Shanghai publication day. The generated fold key falls back
// to firstSeenAt for undated copies, so guard it before calculating age.
// A 150-day-old article retains 57.5% of its score. Archive matches keep a
// floor, and an explicit search window already expresses the reader's date.
function publicationFreshness(filters: PublicationReadFilters) {
  const query = filters.query;
  if (
    !query ||
    filters.keyword ||
    !/^[\p{Script=Han}\s，、？?]+$/u.test(query) ||
    publicationQuery(query)?.period ||
    publicationCategory(query)
  )
    return;
  const day = shanghaiDayjs().format("YYYY-MM-DD");
  return Prisma.sql`CASE WHEN p."publishedAt" IS NULL OR p."publishedDateShanghai" > ${day}::date
    THEN 0.15::float8 ELSE 0.15 + 0.85 * 150::float8 / (150 + (${day}::date - p."publishedDateShanghai")) END`;
}

// Rank each visible revision once per retrieval method. Reciprocal rank
// fusion uses positions, so SQL tiers and cosine scores need no calibration.
// Preserve original vector positions. For equally recent articles, the
// first 16 lexical hits outrank a purely semantic neighbor.
// Keep the full lexical tail for pagination. Re-read both sets in the same
// database snapshot before selecting a representative for each reprint.
function publicationMatches(filters: RankedFilters, candidates = Prisma.empty) {
  const search = publicationSearch(filters);
  const fields = Prisma.sql`p.id, p."normalizedTitle", p."publishedDateShanghai", p."publishedAt", p."lastSeenAt",
        (s."organizationLevel"::text = ${PUBLICATION_SOURCE_UNIVERSITY_LEVEL}) AS "isUniversity"`;
  const from = Prisma.sql`FROM "Publication" p
      JOIN "PublicationSource" s ON s.id = p."sourceId"
      WHERE ${visibleCandidateSql(filters)}`;
  const condition = filters.lexicalIds
    ? Prisma.sql`p."currentRevisionId"=ANY(${filters.lexicalIds}::text[])`
    : search.condition;
  const freshness = publicationFreshness(filters);
  // Shift the lowest lexical tier (-1) to zero for multiplicative scoring.
  // Hybrid ranking applies the factor once, after combining both ranks.
  const lexicalScore =
    !filters.related && freshness
      ? Prisma.sql`(1 + (${search.score})) * ${freshness}`
      : search.score;
  const lexical = Prisma.sql`SELECT ${fields}, ${lexicalScore} AS score
        ${from} AND ${condition} ${candidates}`;
  const filtered = filters.related
    ? Prisma.sql`
    lexical AS (${lexical}),
    ranks AS (
      SELECT id, 1::float8 AS weight, row_number() OVER (ORDER BY score DESC, "publishedAt" DESC NULLS LAST, "lastSeenAt" DESC, id) AS position
      FROM lexical
      UNION ALL
      SELECT p.id, v.weight, v.position
      FROM jsonb_to_recordset(${JSON.stringify(filters.related)}::jsonb)
        AS v(id text, position int, weight float8)
      JOIN "Publication" p ON p."currentRevisionId"=v.id
      JOIN "PublicationSource" s ON s.id=p."sourceId"
      WHERE ${visibleCandidateSql(filters)}
        ${semanticConstraints(filters)}
    ), fused AS (
      SELECT id, sum(1.0::float8/(60+position)) * max(weight) AS score
      FROM ranks GROUP BY id
    ), filtered AS (
      SELECT ${fields}, f.score * ${freshness ?? Prisma.sql`1`} AS score FROM fused f JOIN "Publication" p ON p.id=f.id
      JOIN "PublicationSource" s ON s.id=p."sourceId"
    )`
    : Prisma.sql`filtered AS (${lexical})`;
  // The stored title is already normalized. Group by exact bytes to avoid
  // locale sorting the entire archive. The full window lets the winning
  // copy include later reprints in both its count and its best score.
  const matches = filters.fold
    ? Prisma.sql`
      SELECT id, "publishedAt", "lastSeenAt", "groupSize", relevance
      FROM (
        SELECT filtered.*,
          row_number() OVER copies AS choice,
          count(*) OVER copies AS "groupSize",
          max(score) OVER copies AS relevance
        FROM filtered
        WINDOW copies AS (
          PARTITION BY "normalizedTitle" COLLATE "C", "publishedDateShanghai"
          ORDER BY "isUniversity" DESC, "lastSeenAt" DESC, id ASC
          ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
        )
      ) ranked
      WHERE choice = 1`
    : Prisma.sql`SELECT id, "publishedAt", "lastSeenAt", 1::bigint AS "groupSize", score AS relevance FROM filtered`;
  return Prisma.sql`WITH ${filtered}, matches AS (${matches})`;
}

const matchOrder = Prisma.sql`m.relevance DESC, m."publishedAt" DESC NULLS LAST, m."lastSeenAt" DESC, m.id ASC`;

function publicationCategory(query: string) {
  const parsed = publicationQuery(query);
  if (
    parsed?.type &&
    !parsed.period &&
    !parsed.focus &&
    !parsed.topics.length &&
    !parsed.text
  ) {
    return parsed.type;
  }
}

// Global search needs a short list, without the total, article bodies or
// attachments. Pick the same representatives as the folded public list.
export async function searchPublicationHeadlines(query: string, limit: number) {
  const type = publicationCategory(query);
  if (type) {
    // Only a category was requested. All scores are equal, so a full page
    // of dated results from complete Shanghai days is already definitive.
    const since = shanghaiDayjs().startOf("day").subtract(29, "day").toDate();
    const recent = await queryHeadlines({ type }, limit, since);
    if (recent.length === limit && recent.at(-1)?.publishedAt) return recent;
  }
  return withRelatedPublications({ query }, (filters) =>
    queryHeadlines(filters, limit),
  );
}

function queryHeadlines(filters: RankedFilters, limit: number, since?: Date) {
  // An undated university copy can represent a dated reprint.
  const candidates = since
    ? Prisma.sql`AND (p."publishedAt" >= ${since} OR p."publishedAt" IS NULL)`
    : Prisma.empty;
  return prisma.$queryRaw<
    {
      id: string;
      title: string;
      publicationType: "news" | "notice";
      source: string;
      publishedAt: Date | null;
    }[]
  >`
    ${publicationMatches({ ...filters, fold: true }, candidates)},
    page AS (
      SELECT * FROM matches m ORDER BY ${matchOrder} LIMIT ${limit}
    )
    SELECT m.id,p.title,p."publicationType",s.name AS source,m."publishedAt"
    FROM page m JOIN "Publication" p ON p.id=m.id
    JOIN "PublicationSource" s ON s.id=p."sourceId"
    ORDER BY ${matchOrder}`;
}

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
function publicationPageQuery(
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
    p.id, p."publicationType", coalesce(a.topics, '{}'::text[]) AS topics,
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

function foldGroup(size: bigint) {
  return size > 1n ? { foldGroup: { siblingCount: Number(size) - 1 } } : {};
}

// Web cards need neither canonical URLs nor the attachment aggregate.
export async function listPublicationPreviews(
  filters: PublicationReadFilters,
  page: number,
) {
  const pagination = normalizePublicationPagination({ page });
  type Row = { total: bigint } & (
    | { id: null }
    | {
        id: string;
        groupSize: bigint;
        publicationType: "news" | "notice";
        topics: string[];
        source: PublicPublicationSource;
        title: string | null;
        summary: string | null;
        publishedAt: Date | null;
        updatedAtSource: Date | null;
      }
  );
  const rows = await withRelatedPublications(filters, (ranked) =>
    observeDatabaseOperation("publications.web_page", () =>
      prisma.$queryRaw<Row[]>(
        publicationPageQuery(ranked, pagination, "preview"),
      ),
    ),
  );
  const data = rows.flatMap((row) => {
    if (row.id === null) return [];
    const title = row.title ?? "";
    return [
      {
        id: row.id,
        publicationType: row.publicationType,
        topics: row.topics,
        source: row.source,
        revision: {
          title,
          summary: publicationListSummary(row.source.id, title, row.summary),
          publishedAt: row.publishedAt,
          updatedAtSource: row.updatedAtSource,
        },
        ...foldGroup(row.groupSize),
      },
    ];
  });
  const { pageSize, skip } = pagination;
  const total = Number(rows[0].total);
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  return {
    data,
    redirectPage: page > lastPage ? lastPage : null,
    pagination:
      filters.fold || filters.query
        ? { page, pageSize, total, totalPages: lastPage }
        : { page, pageSize, hasNextPage: total > skip + pageSize },
  };
}

async function queryPublicationPage(
  filters: PublicationReadFilters,
  pagination: PublicationReadPagination,
) {
  type PageRow = { total: bigint } & (
    | (SummaryRow & { groupSize: bigint })
    | { publicationId: null }
  );
  const rows = await withRelatedPublications(filters, (ranked) =>
    observeDatabaseOperation(
      filters.fold ? "publications.folded_page" : "publications.page",
      () =>
        prisma.$queryRaw<PageRow[]>(
          publicationPageQuery(ranked, pagination, "summary"),
        ),
    ),
  );
  const data = rows.flatMap((row) => {
    if (row.publicationId === null) return [];
    const mapped = mapPublication({
      id: row.publicationId,
      canonicalUrl: row.canonicalUrl,
      publicationType: row.visiblePublicationType,
      source: row.source,
      currentRevision: row,
    });
    if (!mapped) return [];
    return [{ ...mapped, ...foldGroup(row.groupSize) }];
  });
  return { data, total: Number(rows[0].total) };
}

/** Latest public headlines without the full list's count and attachment reads. */
export function listPublicationHeadlines(limit: number) {
  return observeDatabaseOperation("publications.headlines", () =>
    queryLatestHeadlines(limit),
  );
}

async function queryLatestHeadlines(limit: number) {
  const rows = await prisma.$queryRaw<
    {
      id: string;
      sourceName: string;
      title: string | null;
      publishedAt: Date | null;
    }[]
  >`
    SELECT p.id, s.name AS "sourceName", cr.title, cr."publishedAt"
    FROM "Publication" p
    JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
    JOIN "PublicationSource" s ON s.id = p."sourceId"
    WHERE ${publicPublicationWhereSql()}
    ORDER BY p."publishedAt" DESC NULLS LAST, p."lastSeenAt" DESC, p.id
    LIMIT ${publicationLimit(limit, 20)}`;
  return rows.map(({ id, sourceName, title, publishedAt }) => ({
    id,
    source: { name: sourceName },
    revision: { title: title ?? "", publishedAt },
  }));
}

/** A bounded public-only existence read for the page's no-data/no-match copy. */
export async function hasPublicPublications() {
  return Boolean(
    await prisma.publication.findFirst({
      where: publicPublicationWhere(),
      select: { id: true },
    }),
  );
}

export async function listPublications(
  input: {
    filters?: PublicationReadFilters;
    pagination?: PaginationInput;
  } = {},
): Promise<PublicPublicationList> {
  const pagination = normalizePublicationPagination(input.pagination);

  const filters = input.filters ?? {};
  const { data, total } = await queryPublicationPage(filters, pagination);

  return {
    data,
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.pageSize)),
    },
  };
}
