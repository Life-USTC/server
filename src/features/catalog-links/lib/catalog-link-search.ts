import {
  CATALOG_LINK_GROUP_ORDER,
  type CatalogLinkGroup,
} from "@/features/catalog-links/lib/catalog-links";

export type CatalogLinkSearchable = {
  description: string;
  descriptionPinyin: string;
  group: CatalogLinkGroup;
  title: string;
  titlePinyin: string;
  url: string;
};

export function searchQueryToTokens(query: string) {
  return query
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .split(" ")
    .filter(Boolean);
}

export function linkMatchesTokens(
  link: CatalogLinkSearchable,
  tokens: string[],
) {
  const title = link.title.toLowerCase();
  const description = link.description.toLowerCase();
  const url = link.url.toLowerCase();
  return tokens.every(
    (token) =>
      title.includes(token) ||
      description.includes(token) ||
      url.includes(token) ||
      link.titlePinyin.includes(token) ||
      link.descriptionPinyin.includes(token),
  );
}

export function filterCatalogLinks<Link extends CatalogLinkSearchable>(
  links: Link[],
  query: string,
) {
  const tokens = searchQueryToTokens(query);
  return tokens.length === 0
    ? links
    : links.filter((link) => linkMatchesTokens(link, tokens));
}

export function groupCatalogLinks<Link extends CatalogLinkSearchable>(
  links: Link[],
  query: string,
  labels: Record<CatalogLinkGroup, string>,
) {
  const visibleLinks = filterCatalogLinks(links, query);

  return CATALOG_LINK_GROUP_ORDER.map((group) => ({
    group,
    label: labels[group],
    links: visibleLinks.filter((link) => link.group === group),
  })).filter((entry) => entry.links.length > 0);
}
