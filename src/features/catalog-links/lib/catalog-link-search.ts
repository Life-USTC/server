import {
  CATALOG_LINK_DIRECTORY,
  CATALOG_LINK_DIRECTORY_ORDER,
  type CatalogLinkDirectoryGroup,
} from "./catalog-link-directory";
import type { CatalogLinkGroup } from "./catalog-links";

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

export function groupCatalogLinks<
  Link extends CatalogLinkSearchable & { slug: string },
>(
  links: Link[],
  query: string,
  labels: Record<CatalogLinkDirectoryGroup, string>,
) {
  const visibleLinks = filterCatalogLinks(links, query);
  const matchingLinks = new Map(visibleLinks.map((link) => [link.slug, link]));

  const groups = CATALOG_LINK_DIRECTORY_ORDER.map((group) => ({
    group,
    label: labels[group],
    links: Object.keys(CATALOG_LINK_DIRECTORY[group]).flatMap((slug) => {
      const link = matchingLinks.get(slug);
      if (!link) return [];
      matchingLinks.delete(slug);
      return [link];
    }),
  }));

  groups
    .find(({ group }) => group === "campusServices")
    ?.links.push(...matchingLinks.values());
  return groups.filter(({ links }) => links.length > 0);
}
