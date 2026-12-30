import {
  CATALOG_LINK_GROUP_ORDER,
  CATALOG_LINK_GROUPS,
  type CatalogLinkGroup,
} from "./catalog-link-catalog";

export {
  CATALOG_LINK_GROUP_ORDER,
  CATALOG_LINK_GROUPS,
  type CatalogLinkCategory,
  type CatalogLinkGroup,
  type CatalogLinkIcon,
  type CatalogLinkItem,
  type LocalizedCatalogLinkItem,
  localizeCatalogLink,
  localizeCatalogLinks,
  USTC_CATALOG_LINKS,
} from "./catalog-link-catalog";

const CATALOG_LINK_GROUP_BY_SLUG: Record<string, CatalogLinkGroup> =
  Object.fromEntries(
    CATALOG_LINK_GROUP_ORDER.flatMap((group) =>
      CATALOG_LINK_GROUPS[group].map((slug) => [slug, group] as const),
    ),
  );

export function getCatalogLinkGroup(slug: string): CatalogLinkGroup {
  return CATALOG_LINK_GROUP_BY_SLUG[slug] ?? "leastClicked";
}

export type LinkClickStats = Record<string, number>;
export type CatalogLinkPreferences = {
  clickStats: LinkClickStats;
  pinnedSlugs: string[];
};

/** Tracking redirect that records an authenticated visit then 307s to the target. */
export function catalogLinkVisitHref(slug: string) {
  return `/api/catalog/links/resolve?slug=${encodeURIComponent(slug)}`;
}
