import { redirect } from "@sveltejs/kit";
import { collapsePublicationListSearchParams } from "@/features/publications/lib/publication-read-request-schemas";
import { getPublicationPageCopy } from "@/features/publications/server/publication-page-copy";
import {
  hasPublicPublications,
  listPublications,
  type PublicationReadFilters,
  type PublicPublicationSource,
  publicPublicationSqlPredicates,
} from "@/features/publications/server/publication-public-read-service";
import { listPublicationSourceOptions } from "@/features/publications/server/publication-source-directory-service";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { publicationsQuerySchema } from "@/lib/api/schemas/request-schemas";
import { prisma } from "@/lib/db/prisma";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import { publicationListSummary } from "./publication-summary";

const FILTER_PARAMS = [
  "type",
  "keyword",
  "source",
  "organizationLevel",
  "query",
  "fold",
] as const;
const MAX_NEWS_LOOKAHEAD_PAGE = 5_000;

function parsePage(value: string | null) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

async function readNewsPage(filters: PublicationReadFilters, page: number) {
  const pageSize = 20;
  if (filters.fold || filters.query) {
    const result = await listPublications({
      filters,
      pagination: { page, pageSize },
    });
    return {
      pagination: result.pagination,
      lastPage: result.pagination.totalPages,
      data: result.data.map(
        ({ id, publicationType, topics, source, revision, foldGroup }) => ({
          id,
          publicationType,
          topics,
          source,
          revision: {
            title: revision.title,
            summary: publicationListSummary(
              source.id,
              revision.title,
              revision.summary,
            ),
            publishedAt: revision.publishedAt,
            updatedAtSource: revision.updatedAtSource,
          },
          ...(foldGroup && { foldGroup }),
        }),
      ),
    };
  }

  const skip = (page - 1) * pageSize;
  const pageEnd = skip + pageSize;
  const { publication, revision, source } =
    publicPublicationSqlPredicates(filters);

  type Row = {
    visibleCount: bigint;
    id: string | null;
    publicationType: "news" | "notice";
    topics: string[];
    sourceId: string;
    name: string;
    organizationLevel: PublicPublicationSource["organizationLevel"];
    title: string | null;
    summary: string | null;
    publishedAt: Date | null;
    updatedAtSource: Date | null;
  };
  // The ordered prefix needs one lookahead row. When it ends before this page,
  // its count is exact. Deep offsets retain the bulk query for the full set.
  const pageQuery =
    page <= MAX_NEWS_LOOKAHEAD_PAGE
      ? Prisma.sql`
          WITH visible AS MATERIALIZED (
            SELECT p.*, row_number() OVER (
              ORDER BY p."publishedAt" DESC NULLS LAST, p."lastSeenAt" DESC, p.id ASC
            ) AS position
            FROM (
              SELECT p.id, p."publicationType", p."sourceId", p."currentRevisionId",
                     p."publishedAt", p."lastSeenAt"
              FROM "Publication" p
              WHERE ${publication}
              ORDER BY p."publishedAt" DESC NULLS LAST, p."lastSeenAt" DESC, p.id ASC
              -- Preserve the sort boundary so revision checks can stop at the lookahead.
              OFFSET 0
            ) p
            WHERE p."sourceId" = ANY(ARRAY(SELECT s.id FROM "PublicationSource" s WHERE ${source}))
              AND (SELECT true FROM "PublicationRevision" cr
                   WHERE cr.id = p."currentRevisionId" AND ${revision}
                   LIMIT 1)
            ORDER BY p."publishedAt" DESC NULLS LAST, p."lastSeenAt" DESC, p.id ASC
            LIMIT ${pageEnd + 1}
          ), page_rows AS (
            SELECT * FROM visible WHERE position > ${skip} AND position <= ${pageEnd}
          )
        `
      : Prisma.sql`
          WITH visible AS MATERIALIZED (
            SELECT p.id, p."publicationType", p."sourceId", p."currentRevisionId",
                   p."publishedAt", p."lastSeenAt"
            FROM "Publication" p
            JOIN "PublicationSource" s ON s.id = p."sourceId"
            JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
            WHERE ${publication} AND ${revision} AND ${source}
          ), page_rows AS (
            SELECT * FROM visible
            ORDER BY "publishedAt" DESC NULLS LAST, "lastSeenAt" DESC, id ASC
            LIMIT ${pageSize} OFFSET ${skip}
          )
        `;
  const rows = await prisma.$queryRaw<Row[]>`
    ${pageQuery}
    SELECT bounds."visibleCount", p.id, p."publicationType", coalesce(a.topics,'{}'::text[]) AS topics, p."sourceId", s.name,
           s."organizationLevel", cr.title, cr.summary, cr."publishedAt", cr."updatedAtSource"
    FROM (SELECT count(*) AS "visibleCount" FROM visible) bounds
    LEFT JOIN page_rows p ON true
    LEFT JOIN "PublicationSource" s ON s.id = p."sourceId"
    LEFT JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
    LEFT JOIN "PublicationAnalysis" a ON a."revisionId"=cr.id
    ORDER BY p."publishedAt" DESC NULLS LAST, p."lastSeenAt" DESC, p.id ASC
  `;
  const visibleCount = Number(rows[0].visibleCount);
  return {
    pagination: { page, pageSize, hasNextPage: visibleCount > pageEnd },
    lastPage:
      visibleCount <= skip
        ? Math.max(1, Math.ceil(visibleCount / pageSize))
        : null,
    data: rows.flatMap(
      ({
        id,
        publicationType,
        topics,
        sourceId,
        name,
        organizationLevel,
        title,
        summary,
        publishedAt,
        updatedAtSource,
      }) =>
        id === null
          ? []
          : [
              {
                id,
                publicationType,
                topics,
                source: { id: sourceId, name, organizationLevel },
                revision: {
                  title: title ?? "",
                  summary: publicationListSummary(
                    sourceId,
                    title ?? "",
                    summary,
                  ),
                  publishedAt,
                  updatedAtSource,
                },
                foldGroup: undefined,
              },
            ],
    ),
  };
}

export async function loadPublicationListPage(url: URL, locale: AppLocale) {
  // The filter form posts its source and level checkboxes as repeated params;
  // collapsing them first lets the page and /api/publications share one schema.
  const searchParams = collapsePublicationListSearchParams(url.searchParams);
  const rawQuery = Object.fromEntries(
    FILTER_PARAMS.flatMap((key) => {
      const value = searchParams.get(key)?.trim();
      return value ? [[key, value]] : [];
    }),
  );
  const parsedQuery = publicationsQuerySchema.safeParse(rawQuery);
  const filters = parsedQuery.success ? parsedQuery.data : {};
  const requestedPage = parsePage(url.searchParams.get("page"));
  const [{ lastPage, ...publications }, sourceOptions] = await Promise.all([
    runCloudflareTraceSpan(
      "publication.list.read",
      { "publication.folded": Boolean(filters.fold) },
      () => readNewsPage(filters, requestedPage),
    ),
    runCloudflareTraceSpan(
      "publication.list.source_options",
      {},
      listPublicationSourceOptions,
    ),
  ]);
  if (lastPage !== null && requestedPage > lastPage) {
    const target = new URL(url);
    target.searchParams.set("page", String(lastPage));
    redirect(307, `${target.pathname}${target.search}`);
  }
  const copy = getPublicationPageCopy(locale);

  const hasPublications =
    publications.data.length > 0 || (await hasPublicPublications());
  return {
    hasPublications,
    publications,
    filters,
    sourceOptions,
    copy,
  };
}
