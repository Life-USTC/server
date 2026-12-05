import { redirect } from "@sveltejs/kit";
import { collapsePublicationListSearchParams } from "@/features/publications/lib/publication-read-request-schemas";
import { getPublicationPageCopy } from "@/features/publications/server/publication-page-copy";
import {
  hasPublicPublications,
  listPublications,
  type PublicationReadFilters,
  type PublicPublicationSource,
  publicPublicationWhereSql,
} from "@/features/publications/server/publication-public-read-service";
import { listPublicationSourceOptions } from "@/features/publications/server/publication-source-directory-service";
import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { publicationsQuerySchema } from "@/lib/api/schemas/request-schemas";
import { prisma } from "@/lib/db/prisma";
import { buildPaginatedResponse } from "@/lib/pagination";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";

const FILTER_PARAMS = [
  "type",
  "source",
  "organizationLevel",
  "query",
  "fold",
] as const;

function parsePage(value: string | null) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

async function readNewsPage(filters: PublicationReadFilters, page: number) {
  const pageSize = 20;
  if (filters.fold) {
    const result = await listPublications({
      filters,
      pagination: { page, pageSize },
    });
    return {
      pagination: result.pagination,
      data: result.data.map(
        ({ id, publicationType, source, revision, foldGroup }) => ({
          id,
          publicationType,
          source,
          revision: {
            title: revision.title,
            summary: revision.summary,
            publishedAt: revision.publishedAt,
            updatedAtSource: revision.updatedAtSource,
          },
          ...(foldGroup && { foldGroup }),
        }),
      ),
    };
  }

  const visible = Prisma.sql`FROM "Publication" p
    JOIN "PublicationSource" s ON s.id = p."sourceId"
    JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
    WHERE ${publicPublicationWhereSql(filters, "pattern")}`;
  type Row = {
    id: string;
    publicationType: "news" | "notice";
    sourceId: string;
    name: string;
    organizationLevel: PublicPublicationSource["organizationLevel"];
    title: string;
    summary: string | null;
    publishedAt: Date | null;
    updatedAtSource: Date | null;
  };
  const offset = (page - 1) * pageSize;
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT p.id, p."publicationType", p."sourceId", s.name, s."organizationLevel",
      cr.title, cr.summary, cr."publishedAt", cr."updatedAtSource"
    ${visible}
    ORDER BY p."publishedAt" DESC NULLS LAST, p."lastSeenAt" DESC, p.id ASC
    LIMIT ${pageSize + 1} OFFSET ${offset}`;
  const data = rows.slice(0, pageSize).map((row) => ({
    id: row.id,
    publicationType: row.publicationType,
    source: {
      id: row.sourceId,
      name: row.name,
      organizationLevel: row.organizationLevel,
    },
    revision: {
      title: row.title ?? "",
      summary: row.summary,
      publishedAt: row.publishedAt,
      updatedAtSource: row.updatedAtSource,
    },
    foldGroup: undefined,
  }));
  if (rows.length > pageSize)
    return { data, pagination: { page, pageSize, hasNextPage: true } };
  // An empty deep link still redirects to the actual last page.
  const total =
    page > 1 && !rows.length
      ? Number(
          (
            await prisma.$queryRaw<
              { total: bigint }[]
            >`SELECT count(*) AS total ${visible}`
          )[0].total,
        )
      : offset + rows.length;
  return buildPaginatedResponse(data, page, pageSize, total);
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
  const [publications, sourceOptions] = await Promise.all([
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
  if (
    "totalPages" in publications.pagination &&
    publications.pagination.totalPages > 0 &&
    requestedPage > publications.pagination.totalPages
  ) {
    const target = new URL(url);
    target.searchParams.set("page", String(publications.pagination.totalPages));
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
