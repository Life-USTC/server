import { reviewedSignals } from "@/features/agent/server/reviewed-search";
import { publicationQuery } from "@/features/publications/lib/publication-query";
import { PUBLICATION_SOURCE_UNIVERSITY_LEVEL } from "@/features/publications/lib/publication-source-levels";
import { Prisma } from "@/generated/prisma/client";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import type { RelatedRevision } from "./publication-embeddings";
import type { PublicationReadFilters } from "./publication-public-types";
import { visibleCandidateSql } from "./publication-public-visibility";
import {
  periodFilter,
  publicationSearch,
  semanticConstraints,
} from "./publication-search";

export type RankedFilters = PublicationReadFilters & {
  related?: RelatedRevision[];
  lexicalIds?: string[];
};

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
export function publicationMatches(
  filters: RankedFilters,
  candidates = Prisma.empty,
) {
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
  const q = filters.query;
  const parsed = q ? publicationQuery(q, filters.type) : undefined;
  const includeReviewed = q && !publicationCategory(q);
  // Preserve explicit publication windows, source filters and type. Reviewed
  // facts add an independent lexical candidate set, even on vector timeout.
  const signals = includeReviewed
    ? Prisma.sql`
    reviewed AS (${reviewedSignals(q, new Date())}),
    candidates AS (
      SELECT p.id ${from} AND ${condition} ${candidates}
      UNION
      SELECT p.id FROM reviewed r JOIN "Publication" p ON p."currentRevisionId"=r."revisionId"
      JOIN "PublicationSource" s ON s.id=p."sourceId"
      WHERE r.hit AND ${visibleCandidateSql(filters)}
      ${parsed?.type && !filters.type ? Prisma.sql`AND p."publicationType"=${parsed.type}::"PublicationType"` : Prisma.empty}
      ${parsed?.period ? Prisma.sql`AND ${periodFilter(parsed.period)}` : Prisma.empty}
      ${candidates}
    ),`
    : Prisma.empty;
  const recent = freshness ?? Prisma.sql`1::float8`;
  const weight =
    includeReviewed && !parsed?.period && !filters.keyword
      ? Prisma.sql`CASE r.availability WHEN 1 THEN 1.25::float8 WHEN -1 THEN 0.45 * (${recent}) ELSE ${recent} END`
      : recent;
  const evidence = includeReviewed
    ? Prisma.sql`GREATEST(CASE WHEN r.hit THEN 1 ELSE -1 END,${search.score})`
    : search.score;
  const lexicalScore =
    !filters.related && includeReviewed
      ? Prisma.sql`(1 + (${evidence})) * (${weight})`
      : evidence;
  const signalJoin = includeReviewed
    ? Prisma.sql`LEFT JOIN reviewed r ON r."revisionId"=p."currentRevisionId"`
    : Prisma.empty;
  const lexical = includeReviewed
    ? Prisma.sql`SELECT ${fields},${lexicalScore} AS score
    FROM candidates c JOIN "Publication" p ON p.id=c.id JOIN "PublicationSource" s ON s.id=p."sourceId" ${signalJoin}`
    : Prisma.sql`SELECT ${fields}, ${lexicalScore} AS score ${from} AND ${condition} ${candidates}`;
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
      SELECT ${fields}, f.score * (${weight}) AS score FROM fused f JOIN "Publication" p ON p.id=f.id
      JOIN "PublicationSource" s ON s.id=p."sourceId" ${signalJoin}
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
  return Prisma.sql`WITH ${signals} ${filtered}, matches AS (${matches})`;
}

export const matchOrder = Prisma.sql`m.relevance DESC, m."publishedAt" DESC NULLS LAST, m."lastSeenAt" DESC, m.id ASC`;

export function publicationCategory(query: string) {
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

export function lexicalCandidateQuery(
  filters: PublicationReadFilters,
  candidateLimit: number,
) {
  return Prisma.sql`
      SELECT p."currentRevisionId" AS id FROM "Publication" p
      JOIN "PublicationSource" s ON s.id=p."sourceId"
      WHERE ${visibleCandidateSql(filters)} AND ${publicationSearch(filters).condition}
      LIMIT ${candidateLimit + 1}`;
}

export function rankedHeadlineQuery(
  filters: RankedFilters,
  limit: number,
  { includeSummary, since }: { includeSummary: boolean; since?: Date },
) {
  // An undated university copy can represent a dated reprint.
  const candidates = since
    ? Prisma.sql`AND (p."publishedAt" >= ${since} OR p."publishedAt" IS NULL)`
    : Prisma.empty;
  const excerpt = includeSummary
    ? Prisma.sql`, left(cr.summary, 230) AS summary`
    : Prisma.empty;
  const revisionJoin = includeSummary
    ? Prisma.sql`JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"`
    : Prisma.empty;
  return Prisma.sql`
    ${publicationMatches({ ...filters, fold: true }, candidates)},
    page AS (
      SELECT * FROM matches m ORDER BY ${matchOrder} LIMIT ${limit}
    )
    SELECT m.id,p.title,p."publicationType",s.name AS source,m."publishedAt"${excerpt}
    FROM page m JOIN "Publication" p ON p.id=m.id
    JOIN "PublicationSource" s ON s.id=p."sourceId"
    ${revisionJoin}
    ORDER BY ${matchOrder}`;
}
