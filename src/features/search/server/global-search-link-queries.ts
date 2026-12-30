import {
  linkMatchesTokens,
  searchQueryToTokens,
} from "@/features/catalog-links/lib/catalog-link-search";
import { getPublicCatalogLinksData } from "@/features/catalog-links/server/catalog-link-summary";
import type { AppLocale } from "@/i18n/config";

const MIN_QUERY_LENGTH = 2;

export function searchLinksForGlobal(
  query: string,
  locale: AppLocale,
  limit: number,
) {
  const trimmed = query.trim();
  if (trimmed.length < MIN_QUERY_LENGTH) return [];

  const tokens = searchQueryToTokens(trimmed);
  if (tokens.length === 0) return [];

  // Both locales are mapped from the same bundled list in catalog order.
  const { catalogLinks } = getPublicCatalogLinksData(locale);
  const alternate = getPublicCatalogLinksData(
    locale === "en-us" ? "zh-cn" : "en-us",
  ).catalogLinks;
  return catalogLinks
    .filter(
      (link, index) =>
        linkMatchesTokens(link, tokens) ||
        linkMatchesTokens(alternate[index], tokens),
    )
    .slice(0, limit)
    .map(({ description, slug, title, url }) => ({
      description,
      slug,
      title,
      url,
    }));
}
