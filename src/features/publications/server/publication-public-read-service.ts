import { publicationQuery } from "@/features/publications/lib/publication-query";
import type { PublicationsQuery } from "@/features/publications/lib/publication-read-request-schemas";
import {
  PUBLICATION_SOURCE_UNIVERSITY_LEVEL,
  type PublicationSourceOrganizationLevel,
} from "@/features/publications/lib/publication-source-levels";
import {
  Prisma,
  type Publication,
  type PublicationObject,
  type PublicationObjectLink,
  type PublicationRevision,
} from "@/generated/prisma/client";
import { isNoticeTopic } from "@/lib/api/schemas/notice-keywords";
import { prisma } from "@/lib/db/prisma";
import { observeDatabaseOperation } from "@/lib/metrics/database-operation";
import { normalizePagination, type PaginationInput } from "@/lib/pagination";
import { getCloudflareR2PublicationsBucket } from "@/lib/ports/runtime";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import {
  presentPublicationBody,
  publicationDownloadStem,
} from "./publication-body-render";
import {
  inspectOfficeExtensions,
  publicationDownload,
} from "./publication-download";
import { publicationObjectKey } from "./publication-ingestion-service";
import { publicationSearch } from "./publication-search";
import { publicationListSummary } from "./publication-summary";

const PUBLIC_PUBLICATION_TYPES = ["news", "notice"] as const;
const PUBLIC_OBJECT_STATUSES = ["verified", "linked"] as const;

function isPublicObjectStatus(
  status: string,
): status is (typeof PUBLIC_OBJECT_STATUSES)[number] {
  return PUBLIC_OBJECT_STATUSES.includes(
    status as (typeof PUBLIC_OBJECT_STATUSES)[number],
  );
}

function isPublicPublicationType(
  type: string,
): type is (typeof PUBLIC_PUBLICATION_TYPES)[number] {
  return PUBLIC_PUBLICATION_TYPES.includes(
    type as (typeof PUBLIC_PUBLICATION_TYPES)[number],
  );
}

const revisionSummaryFields = [
  "id",
  "revisionHash",
  "observedAt",
  "isTombstone",
  "publicationType",
  "title",
  "author",
  "reporter",
  "editor",
  "originalPublisher",
  "publishedAt",
  "updatedAtSource",
  "category",
  "summary",
  "sourcePageUrl",
] as const satisfies readonly (keyof PublicationRevision)[];

type PublicPublicationObjectLink = Pick<
  PublicationObjectLink,
  "role" | "sortOrder" | "altText" | "filename" | "sourceUrl"
> & {
  object: Pick<
    PublicationObject,
    "kind" | "sha256" | "size" | "contentType" | "r2Key" | "status"
  >;
};

type PublicPublicationRevision = Pick<
  PublicationRevision,
  (typeof revisionSummaryFields)[number]
> & {
  analysis: { topics: string[] };
  objectLinks: PublicPublicationObjectLink[];
};

type PublicPublicationRecord = Pick<
  Publication,
  "id" | "canonicalUrl" | "publicationType"
> & {
  source: PublicPublicationSource;
  currentRevision: PublicPublicationRevision;
};

type SummaryRow = PublicPublicationRevision & {
  publicationId: string;
  canonicalUrl: string;
  visiblePublicationType: Publication["publicationType"];
  source: PublicPublicationSource;
};

const publicationSource = Prisma.sql`jsonb_build_object(
    'id', s.id, 'name', s.name, 'organizationLevel', s."organizationLevel"
  ) AS source`;

// Both readers keep the revision timestamps as native columns. Only project
// links for the selected publications and let mapObjectLink enforce visibility.
const publicationSummary = Prisma.sql`
  p.id AS "publicationId", p."canonicalUrl", p."publicationType" AS "visiblePublicationType",
  jsonb_build_object('topics', coalesce(a.topics,'{}'::text[])) AS analysis,
  ${publicationSource},
  ${Prisma.join(revisionSummaryFields.map((column) => Prisma.raw(`cr."${column}"`)))},
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'role', link.role, 'sortOrder', link."sortOrder", 'altText', link."altText",
      'filename', link.filename, 'sourceUrl', link."sourceUrl", 'object',
      jsonb_build_object(
        'kind', obj.kind, 'sha256', obj.sha256, 'size', obj.size,
        'contentType', obj."contentType", 'r2Key', obj."r2Key", 'status', obj.status
      )
    ) ORDER BY link."sortOrder", link."createdAt")
    FROM "PublicationObjectLink" link
    JOIN "PublicationObject" obj ON obj.id = link."objectId"
    WHERE link."revisionId" = cr.id
  ), '[]'::jsonb) AS "objectLinks"`;

const publicationRelations = Prisma.sql`
  JOIN "PublicationSource" s ON s.id = p."sourceId"
  JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
  LEFT JOIN "PublicationAnalysis" a ON a."revisionId" = cr.id`;

export type PublicationReadFilters = {
  type?: PublicationsQuery["type"];
  keyword?: string;
  /**
   * Source ids to include (issue #1069). Named for its `source` query
   * parameter rather than pluralized so a validated `publicationsQuerySchema`
   * output is still a `PublicationReadFilters` and can be passed straight
   * through by the REST route and the page loader.
   */
  source?: PublicationsQuery["source"];
  /** Source organization levels to include; ANDs with `source`. */
  organizationLevel?: PublicationsQuery["organizationLevel"];
  query?: PublicationsQuery["query"];
  /**
   * Opt-in reprint folding (issue #1068). When true, the list groups
   * same-article reprints across news.ustc.edu.cn sections/columns by
   * (normalized title, published date) and returns one representative row
   * per group. Defaults to false (unfolded) — this is an explicit product
   * choice, not yet a settled default; see the PR description.
   */
  fold?: boolean;
};

export type PublicationReadPagination = Pick<
  ReturnType<typeof normalizePublicationPagination>,
  "page" | "pageSize" | "skip"
>;

export type PublicPublicationObject = {
  kind: PublicPublicationObjectLink["object"]["kind"];
  sha256: string;
  size: number;
  contentType: string;
  status: "verified" | "linked";
  url: string;
  sortOrder: number | null;
  altText: string | null;
  filename: string | null;
  sourceUrl: string | null;
};

export type PublicPublicationImage = {
  id: string;
  url: string;
  altText: string | null;
  title: string | null;
  caption: string | null;
};

export type PublicPublicationSource = {
  id: string;
  name: string;
  organizationLevel: PublicationSourceOrganizationLevel;
};

export type PublicPublicationRevisionSummary = {
  id: string;
  revisionHash: string;
  observedAt: Date;
  title: string;
  author: string | null;
  reporter: string | null;
  editor: string | null;
  originalPublisher: string | null;
  publishedAt: Date | null;
  updatedAtSource: Date | null;
  category: string | null;
  summary: string | null;
  sourcePageUrl: string | null;
};

/**
 * Present when the list was requested with fold=1 and this row represents a
 * group of 2+ reprints (same normalized title + published date). Absent
 * (rather than `{ siblingCount: 0 }`) for singleton groups and always absent
 * when fold was not requested, so the unfolded response shape is unchanged.
 */
export type PublicPublicationFoldSummary = {
  siblingCount: number;
};

export type PublicPublicationListItem = {
  id: string;
  topics: string[];
  canonicalUrl: string;
  publicationType: "news" | "notice";
  source: PublicPublicationSource;
  revision: PublicPublicationRevisionSummary;
  objects: PublicPublicationObject[];
  foldGroup?: PublicPublicationFoldSummary;
};

/** A sibling reprint of the same article surfaced on the detail page. */
export type PublicPublicationSibling = {
  id: string;
  canonicalUrl: string;
  source: PublicPublicationSource;
  publishedAt: Date | null;
};

export type PublicPublicationDetail = {
  id: string;
  topics: string[];
  canonicalUrl: string;
  publicationType: "news" | "notice";
  source: PublicPublicationSource;
  renderedBodyHtml: string;
  revision: PublicPublicationRevisionSummary & {
    images: PublicPublicationImage[];
    bodyText: string | null;
    bodyMarkdown: string | null;
    extractionMethod: string | null;
    classifierVersion: string | null;
    objects: PublicPublicationObject[];
  };
  /**
   * Other publications sharing this article's normalized title and
   * published date (see issue #1068) — i.e. the same article reprinted
   * under another news.ustc.edu.cn section/column. Always computed
   * (independent of the list `fold` parameter) and empty when there are no
   * siblings.
   */
  alsoPublishedIn: PublicPublicationSibling[];
};

const PUBLICATION_BODY_MARKDOWN_MAX_BYTES = 32 * 1024 * 1024;

export type PublicPublicationList = {
  data: PublicPublicationListItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

export class PublicationReadStorageUnavailableError extends Error {
  readonly code = "publication_read_storage_unavailable";
}

const PUBLICATION_READ_CACHE_CONTROL =
  "public, max-age=0, s-maxage=120, stale-while-revalidate=300";

export const PUBLICATION_READ_CACHE_HEADERS = {
  "Cache-Control": PUBLICATION_READ_CACHE_CONTROL,
  "Cloudflare-CDN-Cache-Control":
    "public, max-age=120, stale-while-revalidate=300",
} as const;

const PUBLICATION_OBJECT_CACHE_HEADERS = {
  // Bytes are immutable, but public eligibility belongs to the current revision.
  // Revalidate in the Worker before returning bytes or an ETag-only response.
  "Cache-Control": "public, no-cache, no-transform",
  "Cloudflare-CDN-Cache-Control": "no-store",
} as const;

function normalizePublicationPagination(input: PaginationInput = {}) {
  return normalizePagination({
    ...input,
    defaultPage: 1,
    defaultPageSize: 20,
    maxPageSize: 50,
  });
}

/**
 * Visibility filter shared by the list, the detail read and the source
 * directory's aggregate, so a source's article count can never disagree with
 * the list it links to.
 */
export function publicPublicationWhere(
  filters: PublicationReadFilters = {},
): Prisma.PublicationWhereInput {
  const typeFilter = filters.type ?? { in: [...PUBLIC_PUBLICATION_TYPES] };
  const where: Prisma.PublicationWhereInput = {
    deletedAt: null,
    publicationType: typeFilter,
    currentRevision: {
      is: {
        isTombstone: false,
        // Only the discovery record carries the effective type.
        publicationType: { in: [...PUBLIC_PUBLICATION_TYPES] },
      },
    },
  };

  if (filters.source && filters.source.length > 0) {
    where.sourceId = { in: filters.source };
  }

  if (filters.organizationLevel && filters.organizationLevel.length > 0) {
    where.source = {
      is: { organizationLevel: { in: filters.organizationLevel } },
    };
  }

  return where;
}

function publicationSourcePredicates(filters: PublicationReadFilters) {
  return {
    ids: filters.source?.length
      ? Prisma.sql`p."sourceId" = ANY(${filters.source})`
      : Prisma.sql`true`,
    level: filters.organizationLevel?.length
      ? Prisma.sql`s."organizationLevel"::text = ANY(${filters.organizationLevel})`
      : Prisma.sql`true`,
  };
}

export function publicPublicationSqlPredicates(
  filters: PublicationReadFilters = {},
) {
  const typeCondition = filters.type
    ? Prisma.sql` = ${filters.type}::"PublicationType"`
    : Prisma.sql` = ANY(${[...PUBLIC_PUBLICATION_TYPES]}::"PublicationType"[])`;
  const publication = [
    Prisma.sql`p."deletedAt" IS NULL`,
    Prisma.sql`p."publicationType"${typeCondition}`,
  ];
  if (filters.keyword) {
    // A literal substring avoids treating user-supplied % and _ as wildcards.
    const match = isNoticeTopic(filters.keyword)
      ? Prisma.sql`a.topics @> ARRAY[${filters.keyword}]::text[]`
      : Prisma.sql`strpos(a."keywordText",${filters.keyword})>0`;
    publication.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "PublicationAnalysis" a WHERE a."revisionId"=p."currentRevisionId" AND ${match}
    )`);
  }
  const { ids, level } = publicationSourcePredicates(filters);
  publication.push(ids);
  return {
    publication: Prisma.join(publication, " AND "),
    revision: Prisma.sql`cr."isTombstone" = false AND cr."publicationType" IN ('news','notice')`,
    source: level,
  };
}

/** Public visibility for a publication (p), its current revision (cr) and source (s). */
export function publicPublicationWhereSql(
  filters: PublicationReadFilters = {},
) {
  const { publication, revision, source } =
    publicPublicationSqlPredicates(filters);
  return Prisma.sql`${publication} AND ${revision} AND ${source}`;
}

// Ranking needs no fields from the revision. The current-revision FK
// guarantees the row exists, and both visibility flags are non-null.
// NOT matches the partial index on hidden revisions.
function visibleCandidateSql(filters: PublicationReadFilters) {
  const { publication, revision, source } =
    publicPublicationSqlPredicates(filters);
  return Prisma.sql`${publication} AND ${source}
    AND p."currentRevisionId" IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM "PublicationRevision" cr
      WHERE cr.id = p."currentRevisionId" AND NOT (${revision})
    )`;
}

// Rank a reprint group by its best match, keeping the university copy as
// its representative. Apply the offset after both visibility and folding.
function publicationMatches(
  filters: PublicationReadFilters,
  candidates = Prisma.empty,
) {
  const search = publicationSearch(filters);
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
  return Prisma.sql`WITH filtered AS (
      SELECT p.id, p."normalizedTitle", p."publishedDateShanghai", p."publishedAt", p."lastSeenAt",
        (s."organizationLevel"::text = ${PUBLICATION_SOURCE_UNIVERSITY_LEVEL}) AS "isUniversity",
        ${search.score} AS score
      FROM "Publication" p
      JOIN "PublicationSource" s ON s.id = p."sourceId"
      WHERE ${visibleCandidateSql(filters)} AND ${search.condition} ${candidates}
    ), matches AS (${matches})`;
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
  return queryHeadlines({ query }, limit);
}

function queryHeadlines(
  filters: PublicationReadFilters,
  limit: number,
  since?: Date,
) {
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

// PostgreSQL needs a known small limit to use the ordered index and hydrate
// only a page in generic plans. Never interpolate an unchecked request value.
function publicationLimit(value: number, maximum: number) {
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new RangeError(`Publication limit must be between 1 and ${maximum}`);
  }
  return Prisma.raw(String(value));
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
  const end = skip + pageSize;
  // Skip from the nearer end. Only one branch runs. The inner constant limit
  // keeps a small index scan viable in generic plans. The outer limit clips
  // a partial final page and prevents any scan beyond the archive.
  return Prisma.sql`
    WITH bounds AS (
      SELECT coalesce(sum(${count}), 0)::bigint AS total
      FROM public.visible_publication_counts() p WHERE ${scope}
    ), matches AS NOT MATERIALIZED (
      SELECT p.id, p."publishedAt", p."lastSeenAt", 1::bigint AS "groupSize", 0 AS relevance
      FROM "Publication" p WHERE ${visibleCandidateSql({ type })} AND ${scope}
    ), page AS (
      (SELECT * FROM matches m WHERE (SELECT total FROM bounds) > ${skip + end}
       ORDER BY ${matchOrder} LIMIT ${limit} OFFSET ${skip})
      UNION ALL
      (SELECT * FROM (
         SELECT * FROM matches m WHERE (SELECT total FROM bounds) <= ${skip + end}
         ORDER BY m."publishedAt" ASC NULLS FIRST, m."lastSeenAt" ASC, m.id DESC
         LIMIT ${limit} OFFSET (SELECT greatest(total - ${end}, 0) FROM bounds)
       ) tail LIMIT (SELECT greatest(total - ${skip}, 0) FROM bounds))
    )`;
}

function publicationPage(
  filters: PublicationReadFilters,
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
  filters: PublicationReadFilters,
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
    ${publicationSource}, cr.title, cr.summary, cr."publishedAt", cr."updatedAtSource"`;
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
  const rows = await observeDatabaseOperation("publications.web_page", () =>
    prisma.$queryRaw<Row[]>(
      publicationPageQuery(filters, pagination, "preview"),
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
  const rows = await prisma.$queryRaw<PageRow[]>(
    publicationPageQuery(filters, pagination, "summary"),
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

function objectReadUrl(kind: string, sha256: string) {
  return `/api/publications/objects/${kind}/${sha256}`;
}

function mapObjectLink(link: PublicPublicationObjectLink) {
  const object = link.object;
  if (
    !object ||
    !isPublicObjectStatus(object.status) ||
    object.kind !== link.role ||
    object.r2Key !== publicationObjectKey(object.kind, object.sha256)
  ) {
    return null;
  }

  return {
    kind: object.kind,
    sha256: object.sha256,
    size: object.size,
    contentType: object.contentType,
    status: object.status,
    url: objectReadUrl(object.kind, object.sha256),
    sortOrder: link.sortOrder,
    altText: link.altText,
    filename: link.filename ?? null,
    sourceUrl: link.sourceUrl ?? null,
  } satisfies PublicPublicationObject;
}

function mapObjects(revision: PublicPublicationRevision) {
  const objects: PublicPublicationObject[] = [];
  for (const link of revision.objectLinks) {
    const object = mapObjectLink(link);
    if (object) objects.push(object);
  }
  return objects;
}

async function readBodyObject(
  revision: PublicPublicationRevision,
  kind: "body_markdown" | "body_html",
) {
  const maxBytes =
    kind === "body_markdown" ? PUBLICATION_BODY_MARKDOWN_MAX_BYTES : 512 * 1024;
  const link = revision.objectLinks.find((candidate) => {
    const object = mapObjectLink(candidate);
    return object?.kind === kind;
  });
  const object = link?.object;
  if (!link || !object || object.size > maxBytes) {
    return null;
  }

  const bucket = requirePublicationsBucket();
  const stored = await bucket.get(object.r2Key);
  if (
    !stored?.body ||
    stored.size !== object.size ||
    (stored.httpMetadata?.contentType !== undefined &&
      stored.httpMetadata.contentType !== object.contentType)
  )
    return null;

  const reader = stored.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(chunk.value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return null;
  }

  if (total !== object.size) return null;

  if (chunks.length === 1) return new TextDecoder().decode(chunks[0]);

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function mapRevisionSummary(revision: PublicPublicationRevision) {
  return {
    id: revision.id,
    revisionHash: revision.revisionHash,
    observedAt: revision.observedAt,
    title: revision.title ?? "",
    author: revision.author,
    reporter: revision.reporter ?? null,
    editor: revision.editor ?? null,
    originalPublisher: revision.originalPublisher ?? null,
    publishedAt: revision.publishedAt,
    updatedAtSource: revision.updatedAtSource,
    category: revision.category,
    summary: revision.summary,
    sourcePageUrl: revision.sourcePageUrl,
  } satisfies PublicPublicationRevisionSummary;
}

function mapPublication(
  record: PublicPublicationRecord,
): PublicPublicationListItem | null {
  const revision = record.currentRevision;
  if (
    !revision ||
    revision.isTombstone ||
    !isPublicPublicationType(record.publicationType) ||
    !isPublicPublicationType(revision.publicationType)
  ) {
    return null;
  }

  return {
    id: record.id,
    canonicalUrl: record.canonicalUrl,
    publicationType: record.publicationType,
    topics: revision.analysis?.topics ?? [],
    source: record.source,
    revision: mapRevisionSummary(revision),
    objects: mapObjects(revision),
  };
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
  const { data, total } = await observeDatabaseOperation(
    filters.fold ? "publications.folded_page" : "publications.page",
    () => queryPublicationPage(filters, pagination),
  );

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

async function findAlsoPublishedIn(record: {
  id: string;
  normalizedTitle: string;
  publishedDateShanghai: Date;
}) {
  const siblings = await prisma.publication.findMany({
    where: {
      ...publicPublicationWhere(),
      id: { not: record.id },
      normalizedTitle: record.normalizedTitle,
      publishedDateShanghai: record.publishedDateShanghai,
    },
    select: {
      id: true,
      canonicalUrl: true,
      publishedAt: true,
      source: { select: { id: true, name: true, organizationLevel: true } },
    },
    orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
  });

  return siblings.map(
    (sibling) =>
      ({
        id: sibling.id,
        canonicalUrl: sibling.canonicalUrl,
        source: sibling.source,
        publishedAt: sibling.publishedAt,
      }) satisfies PublicPublicationSibling,
  );
}

async function readPublicPublicationDetail(
  id: string,
  includeBodyText: boolean,
) {
  type DetailRow = SummaryRow & {
    normalizedTitle: string;
    publishedDateShanghai: Date;
    bodyText: string | null;
    extractionMethod: string | null;
    classifierVersion: string | null;
    attachmentAliases: unknown;
    imageSourceRefs: {
      imageSourceId: string;
      altText: string | null;
      title: string | null;
      caption: string | null;
    }[];
  };
  const where = publicPublicationWhereSql();
  const bodyText = includeBodyText
    ? Prisma.sql`cr."bodyText"`
    : Prisma.sql`NULL::text AS "bodyText"`;
  const [row] = await prisma.$queryRaw<DetailRow[]>`
    SELECT ${publicationSummary}, p."normalizedTitle", p."publishedDateShanghai",
           ${bodyText}, cr."extractionMethod", cr."classifierVersion",
           cr."rawMetadata"->'attachmentAliases' AS "attachmentAliases",
           COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
               'imageSourceId', ref."imageSourceId", 'altText', ref."altText",
               'title', ref.title, 'caption', ref.caption
             ) ORDER BY ref."imageSourceId")
             FROM "PublicationRevisionImageSource" ref
             WHERE ref."revisionId" = cr.id
           ), '[]'::jsonb) AS "imageSourceRefs"
    FROM "Publication" p
    ${publicationRelations}
    WHERE p.id = ${id} AND ${where}
  `;
  if (!row) return null;
  const {
    publicationId,
    canonicalUrl,
    visiblePublicationType,
    source,
    normalizedTitle,
    publishedDateShanghai,
    ...currentRevision
  } = row;
  return {
    id: publicationId,
    canonicalUrl,
    publicationType: visiblePublicationType,
    source,
    normalizedTitle,
    publishedDateShanghai,
    currentRevision,
  };
}

export async function getPublicPublicationById(
  id: string,
  { includeBodyText = true } = {},
) {
  const record = await readPublicPublicationDetail(id, includeBodyText);
  if (!record) return null;
  const publication = mapPublication(record);
  if (!publication) return null;

  const revision = record.currentRevision;
  const [bodyMarkdown, alsoPublishedIn] = await Promise.all([
    readBodyObject(revision, "body_markdown"),
    findAlsoPublishedIn(record),
    inspectOfficeExtensions(publication.objects, async (file, length) => {
      const stored = await requirePublicationsBucket().get(
        publicationObjectKey("asset", file.sha256),
        { range: { offset: 0, length } },
      );
      if (
        !stored ||
        stored.size !== file.size ||
        (stored.httpMetadata?.contentType &&
          stored.httpMetadata.contentType !== file.contentType)
      )
        return null;
      return stored.body;
    }),
  ]);
  const images = revision.imageSourceRefs.map((ref) => ({
    id: ref.imageSourceId,
    url: `/api/publications/images/${ref.imageSourceId}`,
    altText: ref.altText,
    title: ref.title,
    caption: ref.caption,
  }));
  const body = await presentPublicationBody(
    { ...publication, attachmentAliases: revision.attachmentAliases },
    bodyMarkdown,
    images,
    () => readBodyObject(revision, "body_html"),
  );
  return {
    id: publication.id,
    canonicalUrl: publication.canonicalUrl,
    publicationType: publication.publicationType,
    topics: publication.topics,
    source: publication.source,
    renderedBodyHtml: body.html,
    revision: {
      ...publication.revision,
      images,
      bodyText: revision.bodyText ?? null,
      bodyMarkdown,
      extractionMethod: revision.extractionMethod,
      classifierVersion: revision.classifierVersion,
      objects: body.objects,
    },
    alsoPublishedIn,
  } satisfies PublicPublicationDetail;
}

function requirePublicationsBucket() {
  const bucket = getCloudflareR2PublicationsBucket();
  if (!bucket) {
    throw new PublicationReadStorageUnavailableError(
      "R2_PUBLICATIONS binding is required",
    );
  }
  return bucket;
}

function normalizeEtag(etag: string) {
  const trimmed = etag.trim();
  if (trimmed.startsWith('W/"') || trimmed.startsWith('"')) return trimmed;
  return `"${trimmed.replaceAll('"', "")}"`;
}

export function requestMatchesEtag(request: Request, etag: string) {
  const value = request.headers.get("If-None-Match");
  if (!value) return false;
  return value.split(",").some((candidate) => {
    const normalized = candidate.trim().replace(/^W\//, "");
    return normalized === "*" || normalized === etag;
  });
}

type StorageRow = Pick<
  PublicPublicationObjectLink["object"],
  "r2Key" | "size" | "contentType"
> & { downloadStem?: () => Promise<string | undefined> };

// An object may be named differently by each article. A caller selects the
// public article, never the name, and a different article cannot grant access.
async function readPublicationAsset(
  id: string,
  sha256: string,
): Promise<StorageRow | null> {
  if (!id || id.length > 128 || id.includes("\0")) return null;
  const record = await readPublicPublicationDetail(id, false);
  if (!record) return null;
  const article = mapPublication(record);
  const revision = record.currentRevision;
  if (!article || !revision) return null;
  const asset = article.objects.find(
    (object) => object.kind === "asset" && object.sha256 === sha256,
  );
  if (!asset) return null;
  return {
    r2Key: publicationObjectKey("asset", sha256),
    size: asset.size,
    contentType: asset.contentType,
    downloadStem: () =>
      publicationDownloadStem(
        { ...article, attachmentAliases: revision.attachmentAliases },
        sha256,
        () => readBodyObject(revision, "body_markdown"),
      ),
  };
}

async function readPublicObject(input: {
  kind: PublicPublicationObject["kind"];
  sha256: string;
}): Promise<StorageRow | undefined> {
  const { publication, revision } = publicPublicationSqlPredicates();
  const [record] = await prisma.$queryRaw<StorageRow[]>`
    SELECT o."r2Key", o.size, o."contentType"
    FROM "PublicationObject" o
    WHERE o.kind = ${input.kind}::"PublicationObjectKind"
      AND o.sha256 = ${input.sha256}
      AND o.status = ANY(${[...PUBLIC_OBJECT_STATUSES]}::"PublicationObjectStatus"[])
      AND EXISTS (
        SELECT 1 FROM "PublicationObjectLink" link
        JOIN "PublicationRevision" cr ON cr.id = link."revisionId"
        JOIN "Publication" p ON p.id = cr."publicationId" AND p."currentRevisionId" = cr.id
        WHERE link."objectId" = o.id AND link.role = o.kind
          AND ${publication} AND ${revision}
      )
  `;
  return record;
}

export async function getPublicPublicationObjectResponse(input: {
  request: Request;
  kind: PublicPublicationObject["kind"];
  sha256: string;
}) {
  const articleId =
    input.kind === "asset"
      ? new URL(input.request.url).searchParams.get("publication")
      : null;
  const record =
    articleId === null
      ? await readPublicObject(input)
      : await readPublicationAsset(articleId, input.sha256);
  if (
    !record ||
    record.r2Key !== publicationObjectKey(input.kind, input.sha256)
  ) {
    return null;
  }

  const bucket = requirePublicationsBucket();
  const head = await bucket.head(record.r2Key);
  if (!head) return null;
  if (
    head.size !== record.size ||
    (head.httpMetadata?.contentType !== undefined &&
      head.httpMetadata.contentType !== record.contentType)
  ) {
    return null;
  }

  const headers = new Headers(PUBLICATION_OBJECT_CACHE_HEADERS);
  const etag = head.etag ? normalizeEtag(head.etag) : undefined;
  if (etag) headers.set("ETag", etag);
  if (requestMatchesEtag(input.request, etag ?? "")) {
    return new Response(null, { status: 304, headers });
  }

  const stem = await record.downloadStem?.().catch(() => undefined);
  const object = await bucket.get(record.r2Key);
  if (!object?.body || object.size !== record.size) return null;

  headers.set("Content-Type", record.contentType);
  headers.set("Content-Length", String(object.size));
  const { body, disposition } = await publicationDownload(
    input.kind,
    input.sha256,
    record.contentType,
    object.body,
    stem,
  );
  headers.set("Content-Disposition", disposition);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(body, { headers });
}
