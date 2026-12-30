import { publicationTopicNames } from "@/features/publications/lib/notice-topics";
import { Prisma } from "@/generated/prisma/client";
import { isNoticeTopic } from "@/lib/api/schemas/notice-keywords";
import type { PublicationReadFilters } from "./publication-public-types";

type VisibilityFilters = Pick<
  PublicationReadFilters,
  "type" | "source" | "organizationLevel" | "keyword"
>;

const PUBLIC_PUBLICATION_TYPES = ["news", "notice"] as const;
// The partial indexes require literal enum values in generic query plans.
const publicPublicationTypeLiterals = Prisma.sql`'news','notice'`;
const publicRevision = Prisma.sql`cr."isTombstone" = false AND cr."publicationType" IN (${publicPublicationTypeLiterals})`;

export function isPublicPublicationType(
  type: string,
): type is (typeof PUBLIC_PUBLICATION_TYPES)[number] {
  return PUBLIC_PUBLICATION_TYPES.includes(
    type as (typeof PUBLIC_PUBLICATION_TYPES)[number],
  );
}

/** The ORM existence and identity reads only accept the base visibility scope. */
export function publicPublicationWhere(): Prisma.PublicationWhereInput {
  return {
    deletedAt: null,
    publicationType: { in: [...PUBLIC_PUBLICATION_TYPES] },
    currentRevision: {
      is: {
        isTombstone: false,
        publicationType: { in: [...PUBLIC_PUBLICATION_TYPES] },
      },
    },
  };
}

export function publicationSourcePredicates(filters: VisibilityFilters) {
  return {
    ids: filters.source?.length
      ? Prisma.sql`p."sourceId" = ANY(${filters.source})`
      : Prisma.sql`true`,
    level: filters.organizationLevel?.length
      ? Prisma.sql`s."organizationLevel" = ANY(${filters.organizationLevel}::"PublicationSourceOrganizationLevel"[])`
      : Prisma.sql`true`,
  };
}

// Database equivalent of the public keyword normalization for reviewed tags.
// Preserve the human-facing capitalization and spacing in the projection.
const aliases = JSON.stringify(Object.fromEntries(publicationTopicNames));
export const normalizedTagSql = Prisma.sql`lower(btrim(regexp_replace(normalize(tag,NFKC),'[[:space:]]+',' ','g')))`;
export const tagTopicSql = Prisma.sql`(${aliases}::jsonb->>v.term)`;

function approvedTagSql(keyword: string) {
  return Prisma.sql`EXISTS (
   SELECT 1 FROM unnest(tags) tag
   CROSS JOIN LATERAL (VALUES (${normalizedTagSql})) v(term)
   WHERE v.term=${keyword} OR ${tagTopicSql}=${keyword}
 )`;
}

export function publicPublicationSqlPredicates(
  filters: VisibilityFilters = {},
) {
  const typeCondition = filters.type
    ? Prisma.sql` = ${filters.type}::"PublicationType"`
    : Prisma.sql` IN (${publicPublicationTypeLiterals})`;
  const publication = [
    Prisma.sql`p."deletedAt" IS NULL`,
    Prisma.sql`p."publicationType"${typeCondition}`,
  ];
  if (filters.keyword) {
    // The explicit nonempty check admits the partial covering index.
    // Free text still treats % and _ as literal characters.
    const match = isNoticeTopic(filters.keyword)
      ? Prisma.sql`a.topics <> '{}'::text[] AND a.topics @> ARRAY[${filters.keyword}]::text[]`
      : Prisma.sql`strpos(a."keywordText",${filters.keyword})>0`;
    publication.push(Prisma.sql`(EXISTS (
      SELECT 1 FROM "PublicationAnalysis" a WHERE a."revisionId"=p."currentRevisionId" AND ${match}
    ) OR p."currentRevisionId" IN (
      SELECT "revisionId" FROM "CampusBrief" WHERE ${approvedTagSql(filters.keyword)}
      UNION ALL SELECT "revisionId" FROM "CampusItem" WHERE ${approvedTagSql(filters.keyword)}
    ))`);
  }
  const { ids, level } = publicationSourcePredicates(filters);
  publication.push(ids);
  return {
    publication: Prisma.join(publication, " AND "),
    revision: publicRevision,
    source: level,
  };
}

/** Public visibility for a publication (p), its current revision (cr) and source (s). */
export function publicPublicationWhereSql(filters: VisibilityFilters = {}) {
  const { publication, revision, source } =
    publicPublicationSqlPredicates(filters);
  return Prisma.sql`${publication} AND ${revision} AND ${source}`;
}

// Ranking needs no fields from the revision. The current-revision FK
// guarantees the row exists, and both visibility flags are non-null.
// NOT matches the partial index on hidden revisions.
export function visibleCandidateSql(filters: VisibilityFilters) {
  const { publication, revision, source } =
    publicPublicationSqlPredicates(filters);
  return Prisma.sql`${publication} AND ${source}
    AND p."currentRevisionId" IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM "PublicationRevision" cr
      WHERE cr.id = p."currentRevisionId" AND NOT (${revision})
    )`;
}
