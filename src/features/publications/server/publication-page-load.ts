import { redirect } from "@sveltejs/kit";
import { readBriefs } from "@/features/agent/server/timeline";
import { publicationScene } from "@/features/publications/lib/publication-page-navigation";
import { collapsePublicationListSearchParams } from "@/features/publications/lib/publication-read-request-schemas";
import { getPublicationPageCopy } from "@/features/publications/server/publication-page-copy";
import {
  listPublicationPreviews,
  publicPublicationWhere,
} from "@/features/publications/server/publication-public-read-service";
import { listPublicationSourceOptions } from "@/features/publications/server/publication-source-directory-service";
import { publicationOrganizerHrefs } from "@/features/young/server/organizer-profile";
import type { AppLocale } from "@/i18n/config";
import { publicationsQuerySchema } from "@/lib/api/schemas/request-schemas";
import { prisma } from "@/lib/db/prisma";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";

const FILTER_PARAMS = [
  "keyword",
  "source",
  "organizationLevel",
  "query",
  "fold",
] as const;

function parsePage(value: string | null) {
  const parsed = Number(value);
  // Even a page beyond the integer range should redirect to the last page.
  return Number.isInteger(parsed) && parsed > 0
    ? Math.min(parsed, Number.MAX_SAFE_INTEGER)
    : 1;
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
  const type = publicationScene(url.pathname) ?? "news";
  const filters = { ...(parsedQuery.success ? parsedQuery.data : {}), type };
  const requestedPage = parsePage(url.searchParams.get("page"));
  const [{ redirectPage, ...publications }, sourceOptions] = await Promise.all([
    runCloudflareTraceSpan(
      "publication.list.read",
      { "publication.folded": Boolean(filters.fold) },
      () => listPublicationPreviews(filters, requestedPage),
    ),
    runCloudflareTraceSpan(
      "publication.list.source_options",
      {},
      listPublicationSourceOptions,
    ),
  ]);
  if (redirectPage !== null) {
    const target = new URL(url);
    target.searchParams.set("page", String(redirectPage));
    redirect(307, `${target.pathname}${target.search}`);
  }
  const copy = getPublicationPageCopy(locale, filters.type);

  const [organizers, briefs] = await Promise.all([
    publicationOrganizerHrefs([
      ...new Set(publications.data.map((item) => item.source.id)),
    ]),
    readBriefs(
      prisma,
      publications.data.map((item) => item.id),
    ),
  ]);
  const hasPublications =
    publications.data.length > 0 ||
    Boolean(
      await prisma.publication.findFirst({
        where: { ...publicPublicationWhere(), publicationType: type },
        select: { id: true },
      }),
    );
  return {
    hasPublications,
    publications: {
      ...publications,
      data: publications.data.map((item) => {
        const brief = briefs.get(item.id);
        return {
          ...item,
          organizerHref: organizers.get(item.source.id),
          reviewed:
            brief?.revisionId === item.revision.id
              ? ({
                  summary: brief.summary,
                  tags: brief.tags,
                  state:
                    brief.items.length === 1 ? brief.items[0].state : undefined,
                  updated: brief.items.some((i) => i.publicationId !== item.id),
                } as const)
              : undefined,
        };
      }),
    },
    filters,
    sourceOptions,
    copy,
  };
}
