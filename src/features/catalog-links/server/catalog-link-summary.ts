import { pinyin } from "pinyin-pro";
import {
  type CatalogLinkGroup,
  type CatalogLinkIcon,
  getCatalogLinkGroup,
  type LocalizedCatalogLinkItem,
  localizeCatalogLinks,
  USTC_CATALOG_LINKS,
} from "@/features/catalog-links/lib/catalog-links";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";

function toSearchPinyin(text: string) {
  if (!text.trim()) return "";
  return pinyin(text, { toneType: "none" }).replace(/\s+/g, "").toLowerCase();
}

export type CatalogLinkSummary = {
  slug: string;
  title: string;
  url: string;
  description: string;
  /** Pinyin of title for search (lowercase, no spaces). */
  titlePinyin: string;
  /** Pinyin of description for search (lowercase, no spaces). */
  descriptionPinyin: string;
  icon: CatalogLinkIcon;
  group: CatalogLinkGroup;
  isPinned: boolean;
  clickCount: number;
};

function toCatalogLinkSummary(
  link: LocalizedCatalogLinkItem,
): CatalogLinkSummary {
  return {
    ...link,
    titlePinyin: toSearchPinyin(link.title),
    descriptionPinyin: toSearchPinyin(link.description),
    group: getCatalogLinkGroup(link.slug),
    isPinned: false,
    clickCount: 0,
  };
}

// Only the bundled, viewer-independent fields are shared across requests.
const publicLinks = new Map<AppLocale, CatalogLinkSummary[]>();

export function getPublicCatalogLinksData(locale: AppLocale = DEFAULT_LOCALE) {
  let catalogLinks = publicLinks.get(locale);
  if (!catalogLinks) {
    catalogLinks = localizeCatalogLinks(USTC_CATALOG_LINKS, locale).map(
      toCatalogLinkSummary,
    );
    publicLinks.set(locale, catalogLinks);
  }
  return { catalogLinks };
}
