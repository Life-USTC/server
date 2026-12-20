import { publicationQuery } from "@/features/publications/lib/publication-query";
import type { PublicationsQuery } from "@/features/publications/lib/publication-read-request-schemas";
import {
  PUBLICATION_SOURCE_UNIVERSITY_LEVEL,
  type PublicationSourceOrganizationLevel,
} from "@/features/publications/lib/publication-source-levels";
import { Prisma } from "@/generated/prisma/client";
import { isNoticeTopic } from "@/lib/api/schemas/notice-keywords";
import { prisma } from "@/lib/db/prisma";
import { RUNTIME_DATABASE_CONNECTION_TIMEOUT_MS } from "@/lib/db/prisma-adapter";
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

const PUBLICATION_SOURCE_SELECT = {
  id: true,
  name: true,
  organizationLevel: true,
} as const;

const PUBLICATION_REVISION_SUMMARY_SELECT = {
  id: true,
  revisionHash: true,
  observedAt: true,
  isTombstone: true,
  publicationType: true,
  title: true,
  author: true,
  reporter: true,
  editor: true,
  originalPublisher: true,
  publishedAt: true,
  updatedAtSource: true,
  category: true,
  summary: true,
  sourcePageUrl: true,
} as const;

const PUBLICATION_OBJECT_LINKS = {
  select: {
    role: true,
    sortOrder: true,
    altText: true,
    filename: true,
    sourceUrl: true,
    object: {
      select: {
        kind: true,
        sha256: true,
        size: true,
        contentType: true,
        r2Key: true,
        status: true,
      },
    },
  },
  orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
} satisfies Prisma.PublicationRevision$objectLinksArgs;

// Lists only need revision metadata and object links.
const PUBLICATION_LIST_SELECT = {
  id: true,
  canonicalUrl: true,
  publicationType: true,
  source: { select: PUBLICATION_SOURCE_SELECT },
  currentRevision: {
    select: {
      ...PUBLICATION_REVISION_SUMMARY_SELECT,
      analysis: { select: { topics: true } },
      objectLinks: PUBLICATION_OBJECT_LINKS,
    },
  },
} satisfies Prisma.PublicationSelect;

type PublicPublicationRecord = Prisma.PublicationGetPayload<{
  select: typeof PUBLICATION_LIST_SELECT;
}>;

type PublicPublicationRevision = NonNullable<
  PublicPublicationRecord["currentRevision"]
>;

type PublicPublicationObjectLink =
  PublicPublicationRevision["objectLinks"][number];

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
  if (filters.source && filters.source.length > 0) {
    publication.push(Prisma.sql`p."sourceId" = ANY(${filters.source})`);
  }

  return {
    publication: Prisma.join(publication, " AND "),
    revision: Prisma.sql`cr."isTombstone" = false AND cr."publicationType" IN ('news','notice')`,
    source: filters.organizationLevel?.length
      ? Prisma.sql`s."organizationLevel"::text = ANY(${filters.organizationLevel})`
      : Prisma.sql`true`,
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

// Rank a reprint group by its best match, keeping the university copy as
// its representative. Apply the offset after both visibility and folding.
function publicationMatches(filters: PublicationReadFilters, since?: Date) {
  const search = publicationSearch(filters);
  // An undated university copy can represent a dated reprint. Retain it
  // until folding, even when restricting the set of candidate dates.
  const candidates = since
    ? Prisma.sql`AND (p."publishedAt" >= ${since} OR p."publishedAt" IS NULL)`
    : Prisma.empty;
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
      JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
      WHERE ${publicPublicationWhereSql(filters)} AND ${search.condition} ${candidates}
    ), matches AS (${matches})`;
}

const matchOrder = Prisma.sql`relevance DESC, "publishedAt" DESC NULLS LAST, "lastSeenAt" DESC, id ASC`;

// Global search needs a short list, without the total, article bodies or
// attachments. Pick the same representatives as the folded public list.
export async function searchPublicationHeadlines(query: string, limit: number) {
  const parsed = publicationQuery(query);
  if (
    parsed?.type &&
    !parsed.period &&
    !parsed.focus &&
    !parsed.topics.length &&
    !parsed.text
  ) {
    // Only a category was requested. All scores are equal, so a full page
    // of dated results from complete Shanghai days is already definitive.
    const since = shanghaiDayjs().startOf("day").subtract(29, "day").toDate();
    const recent = await queryHeadlines({ type: parsed.type }, limit, since);
    if (recent.length === limit && recent.at(-1)?.publishedAt) return recent;
  }
  return queryHeadlines({ query }, limit);
}

function queryHeadlines(
  filters: PublicationReadFilters,
  limit: number,
  since?: Date,
) {
  return prisma.$queryRaw<
    {
      id: string;
      title: string;
      publicationType: "news" | "notice";
      source: string;
      publishedAt: Date | null;
    }[]
  >`
    ${publicationMatches({ ...filters, fold: true }, since)},
    page AS (
      SELECT * FROM matches ORDER BY ${matchOrder} LIMIT ${limit}
    )
    SELECT page.id,p.title,p."publicationType",s.name AS source,page."publishedAt"
    FROM page JOIN "Publication" p ON p.id=page.id
    JOIN "PublicationSource" s ON s.id=p."sourceId"
    ORDER BY page.relevance DESC, page."publishedAt" DESC NULLS LAST, page."lastSeenAt" DESC, page.id ASC`;
}

async function queryPublicationPage(
  tx: Prisma.TransactionClient,
  filters: PublicationReadFilters,
  pagination: PublicationReadPagination,
) {
  const rows = await tx.$queryRaw<
    { id: string | null; groupSize: bigint | null; total: bigint }[]
  >(Prisma.sql`
    ${publicationMatches(filters)},
    page AS (
      SELECT * FROM matches ORDER BY ${matchOrder}
      LIMIT ${pagination.pageSize} OFFSET ${pagination.skip}
    )
    SELECT page.id, page."groupSize", bounds.total
    FROM (SELECT count(*) AS total FROM matches) bounds
    LEFT JOIN page ON true
    ORDER BY ${matchOrder}
  `);
  const ids = rows.flatMap(({ id }) => (id === null ? [] : [id]));
  const records = ids.length
    ? await tx.publication.findMany({
        where: { id: { in: ids } },
        select: PUBLICATION_LIST_SELECT,
      })
    : [];
  const recordById = new Map(records.map((record) => [record.id, record]));
  const data = rows.flatMap(({ id, groupSize }) => {
    const record = id === null ? undefined : recordById.get(id);
    const mapped = record && mapPublication(record);
    if (!mapped) return [];
    return [
      groupSize && groupSize > 1n
        ? { ...mapped, foldGroup: { siblingCount: Number(groupSize) - 1 } }
        : mapped,
    ];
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
export async function listPublicationHeadlines(limit: number) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new RangeError("Publication headline limit must be between 1 and 20");
  }
  const records = await prisma.publication.findMany({
    where: publicPublicationWhere(),
    select: {
      id: true,
      source: { select: { name: true } },
      currentRevision: { select: { title: true, publishedAt: true } },
    },
    orderBy: [
      { publishedAt: { sort: "desc", nulls: "last" } },
      { lastSeenAt: "desc" },
      { id: "asc" },
    ],
    take: limit,
  });
  return records.flatMap((record) =>
    record.currentRevision
      ? [
          {
            id: record.id,
            source: record.source,
            revision: {
              title: record.currentRevision.title ?? "",
              publishedAt: record.currentRevision.publishedAt,
            },
          },
        ]
      : [],
  );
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
  const { data, total } = await prisma.$transaction(
    async (tx) => {
      if (filters.fold || filters.query || filters.keyword) {
        return queryPublicationPage(tx, filters, pagination);
      }
      const where = publicPublicationWhere(filters);
      const records = await tx.publication.findMany({
        where,
        select: PUBLICATION_LIST_SELECT,
        orderBy: [
          { publishedAt: { sort: "desc", nulls: "last" } },
          { lastSeenAt: "desc" },
          { id: "asc" },
        ],
        skip: pagination.skip,
        take: pagination.pageSize,
      });

      // A short page proves the exact total if the page exists or starts at
      // offset zero. An empty later page only gives an upper bound.
      const reachesEnd =
        records.length < pagination.pageSize &&
        (records.length > 0 || pagination.skip === 0);
      const total = reachesEnd
        ? pagination.skip + records.length
        : await tx.publication.count({ where });
      const data = records.flatMap((record) => {
        const mapped = mapPublication(record);
        return mapped ? [mapped] : [];
      });
      return { data, total };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      // Preserve the driver's connection budget for newly transactional reads.
      maxWait:
        filters.query || filters.fold || filters.keyword
          ? RUNTIME_DATABASE_CONNECTION_TIMEOUT_MS
          : undefined,
    },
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

const publicationRevisionSummaryColumns = Prisma.join(
  Object.keys(PUBLICATION_REVISION_SUMMARY_SELECT).map((column) =>
    Prisma.raw(`cr."${column}"`),
  ),
);

async function readPublicPublicationDetail(
  id: string,
  includeBodyText: boolean,
) {
  type DetailRow = PublicPublicationRevision &
    Pick<PublicPublicationRecord, "canonicalUrl" | "source"> & {
      publicationId: string;
      visiblePublicationType: PublicPublicationRecord["publicationType"];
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
    SELECT p.id AS "publicationId", p."canonicalUrl",
           jsonb_build_object('topics',coalesce(a.topics,'{}'::text[])) AS analysis,
           p."publicationType" AS "visiblePublicationType",
           p."normalizedTitle", p."publishedDateShanghai",
           jsonb_build_object(
             'id', s.id, 'name', s.name, 'organizationLevel', s."organizationLevel"
           ) AS source,
           ${publicationRevisionSummaryColumns},
           ${bodyText}, cr."extractionMethod", cr."classifierVersion",
           cr."rawMetadata"->'attachmentAliases' AS "attachmentAliases",
           COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
               'imageSourceId', ref."imageSourceId", 'altText', ref."altText",
               'title', ref.title, 'caption', ref.caption
             ) ORDER BY ref."imageSourceId")
             FROM "PublicationRevisionImageSource" ref
             WHERE ref."revisionId" = cr.id
           ), '[]'::jsonb) AS "imageSourceRefs",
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
           ), '[]'::jsonb) AS "objectLinks"
    FROM "Publication" p
    JOIN "PublicationSource" s ON s.id = p."sourceId"
    JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
    LEFT JOIN "PublicationAnalysis" a ON a."revisionId"=cr.id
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
