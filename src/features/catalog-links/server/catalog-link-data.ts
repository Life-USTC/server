import {
  CATALOG_LINK_GROUPS,
  type CatalogLinkPreferences,
  USTC_CATALOG_LINKS,
} from "@/features/catalog-links/lib/catalog-links";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import {
  buildCatalogLinkSummaries,
  catalogLinksForSlugs,
  recommendedCatalogLinkSummaries,
} from "./catalog-link-selection";
import type {
  CatalogLinkSummary,
  CatalogLinksData,
} from "./catalog-link-summary";

const MAX_OVERVIEW_LINKS = 4;

export type { CatalogLinkSummary, CatalogLinksData };

export function getPublicCatalogLinksData(locale: AppLocale = DEFAULT_LOCALE): {
  catalogLinks: CatalogLinkSummary[];
  overviewLinks: CatalogLinkSummary[];
} {
  const emptyClickStats: Record<string, number> = {};
  const emptyPinnedSet = new Set<string>();
  const { catalogLinks, catalogLinkBySlug } = buildCatalogLinkSummaries(
    emptyClickStats,
    emptyPinnedSet,
    locale,
  );
  const overviewLinks = catalogLinksForSlugs(
    CATALOG_LINK_GROUPS.mostClicked.slice(0, MAX_OVERVIEW_LINKS),
    catalogLinkBySlug,
  );

  return {
    catalogLinks,
    overviewLinks,
  };
}

const linkSlugs = new Set(USTC_CATALOG_LINKS.map(({ slug }) => slug));

export async function getCatalogLinkPreferences(
  userId: string,
): Promise<CatalogLinkPreferences> {
  const normalizedUserId = userId.trim();
  if (!normalizedUserId) throw new Error("Catalog link user ID is required");
  return withUserDbContext(normalizedUserId, async (tx) => {
    const clickRows = await tx.catalogLinkClick.findMany({
      where: { userId: normalizedUserId },
      select: { slug: true, count: true },
    });
    const pinRows = await tx.workspaceLinkPin.findMany({
      where: { userId: normalizedUserId },
      select: { slug: true },
      orderBy: [{ createdAt: "asc" }, { slug: "asc" }],
    });
    return {
      clickStats: Object.fromEntries(
        clickRows
          .filter(({ slug }) => linkSlugs.has(slug))
          .map(({ slug, count }) => [slug, count]),
      ),
      pinnedSlugs: pinRows
        .map(({ slug }) => slug)
        .filter((slug) => linkSlugs.has(slug)),
    };
  });
}

export async function getSignedInCatalogLinksData(
  userId: string,
  locale: AppLocale = DEFAULT_LOCALE,
): Promise<CatalogLinksData> {
  const { clickStats, pinnedSlugs } = await getCatalogLinkPreferences(userId);
  const pinnedSlugSet = new Set(pinnedSlugs);
  const { catalogLinks, catalogLinkBySlug } = buildCatalogLinkSummaries(
    clickStats,
    pinnedSlugSet,
    locale,
  );
  const pinnedLinks = catalogLinksForSlugs(pinnedSlugs, catalogLinkBySlug);
  const recommendedLinks = recommendedCatalogLinkSummaries(
    clickStats,
    pinnedSlugSet,
    locale,
  );
  const overviewLinks = [...pinnedLinks, ...recommendedLinks].slice(
    0,
    MAX_OVERVIEW_LINKS,
  );

  return {
    catalogLinks,
    recommendedLinks,
    pinnedLinks,
    overviewLinks,
  };
}
