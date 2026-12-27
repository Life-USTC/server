import {
  type CatalogLinkPreferences,
  USTC_CATALOG_LINKS,
} from "@/features/catalog-links/lib/catalog-links";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import { getPublicCatalogLinksData } from "./catalog-link-summary";

export {
  type CatalogLinkSummary,
  getPublicCatalogLinksData,
} from "./catalog-link-summary";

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
) {
  const { clickStats, pinnedSlugs } = await getCatalogLinkPreferences(userId);
  const pinned = new Set(pinnedSlugs);
  const catalogLinks = getPublicCatalogLinksData(locale).catalogLinks.map(
    (link) => ({
      ...link,
      isPinned: pinned.has(link.slug),
      clickCount: clickStats[link.slug] ?? 0,
    }),
  );
  const bySlug = new Map(catalogLinks.map((link) => [link.slug, link]));
  const overviewLinks = pinnedSlugs.flatMap((slug) => bySlug.get(slug) ?? []);
  const limit = 4;
  if (overviewLinks.length < limit) {
    const suggestions = catalogLinks
      .filter((link) => !link.isPinned)
      .sort(
        (a, b) =>
          b.clickCount - a.clickCount ||
          a.title.localeCompare(b.title, "zh-CN"),
      );
    overviewLinks.push(...suggestions.slice(0, limit - overviewLinks.length));
  }
  return { catalogLinks, overviewLinks: overviewLinks.slice(0, limit) };
}
