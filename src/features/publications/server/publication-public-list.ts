import { prisma } from "@/lib/db/prisma";
import { observeDatabaseOperation } from "@/lib/metrics/database-operation";
import { normalizePagination, type PaginationInput } from "@/lib/pagination";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { relatedRevisions } from "./publication-embeddings";
import {
  latestHeadlineQuery,
  publicationPageQuery,
} from "./publication-page-query";
import {
  mapPublication,
  type SummaryRow,
} from "./publication-public-projection";
import type {
  PublicationReadFilters,
  PublicationReadPagination,
  PublicPublicationList,
  PublicPublicationSource,
} from "./publication-public-types";
import { publicPublicationWhere } from "./publication-public-visibility";
import {
  lexicalCandidateQuery,
  publicationCategory,
  type RankedFilters,
  rankedHeadlineQuery,
} from "./publication-ranking-query";
import { publicationListSummary } from "./publication-summary";

function normalizePublicationPagination(input: PaginationInput = {}) {
  return normalizePagination({
    ...input,
    defaultPage: 1,
    defaultPageSize: 20,
    maxPageSize: 50,
  });
}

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
    prisma.$queryRaw<{ id: string }[]>(
      lexicalCandidateQuery(filters, candidateLimit),
    ),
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

// Pick the same representatives as the folded public list. The agent can
// request a short excerpt without a total, article bodies or attachments.
export async function searchPublicationHeadlines(
  query: string,
  limit: number,
  { includeSummary = false }: { includeSummary?: boolean } = {},
) {
  const type = publicationCategory(query);
  if (type) {
    // Only a category was requested. All scores are equal, so a full page
    // of dated results from complete Shanghai days is already definitive.
    const since = shanghaiDayjs().startOf("day").subtract(29, "day").toDate();
    const recent = await queryHeadlines({ type }, limit, {
      includeSummary,
      since,
    });
    if (recent.length === limit && recent.at(-1)?.publishedAt) return recent;
  }
  return withRelatedPublications({ query }, (filters) =>
    queryHeadlines(filters, limit, { includeSummary }),
  );
}

function queryHeadlines(
  filters: RankedFilters,
  limit: number,
  options: { includeSummary: boolean; since?: Date },
) {
  return prisma.$queryRaw<
    {
      id: string;
      title: string;
      publicationType: "news" | "notice";
      source: string;
      publishedAt: Date | null;
      summary?: string | null;
    }[]
  >(rankedHeadlineQuery(filters, limit, options));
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
        revisionId: string;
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
          id: row.revisionId,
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
export function listPublicationHeadlines(
  limit: number,
  source?: string[],
  type?: PublicationReadFilters["type"],
) {
  return observeDatabaseOperation("publications.headlines", () =>
    queryLatestHeadlines(limit, source, type),
  );
}

async function queryLatestHeadlines(
  limit: number,
  source?: string[],
  type?: PublicationReadFilters["type"],
) {
  if (source?.length === 0) return [];
  const rows = await prisma.$queryRaw<
    {
      id: string;
      publicationType: "news" | "notice";
      sourceName: string;
      title: string | null;
      publishedAt: Date | null;
    }[]
  >(latestHeadlineQuery(limit, source, type));
  return rows.map(
    ({ id, publicationType, sourceName, title, publishedAt }) => ({
      id,
      publicationType,
      source: { name: sourceName },
      revision: { title: title ?? "", publishedAt },
    }),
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
