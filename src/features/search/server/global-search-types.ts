export type GlobalSearchResultItem = {
  description: string | null;
  code?: string;
  external?: boolean;
  href: string;
  id: string;
  title: string;
};

export type GlobalSearchResultGroupType =
  | "courses"
  | "homeworks"
  | "links"
  | "publications"
  | "rooms"
  | "sections"
  | "teachers"
  | "todos"
  | "youngEvents"
  | "youngOrganizers";

export type GlobalSearchResultGroup = {
  items: GlobalSearchResultItem[];
  type: GlobalSearchResultGroupType;
  viewAllHref?: string;
  publicationRoutes?: { type: "news" | "notice"; href: string }[];
};

export type GlobalSearchResponse = {
  groups: GlobalSearchResultGroup[];
  query: string;
};

export const GLOBAL_SEARCH_GROUP_ORDER: GlobalSearchResultGroupType[] = [
  "sections",
  "teachers",
  "courses",
  "youngEvents",
  "youngOrganizers",
  "rooms",
  "links",
  "publications",
  "homeworks",
  "todos",
];
