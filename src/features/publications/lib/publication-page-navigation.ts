import type { PublicationListFilters } from "../components/publication-component-types";

export function publicationListHref(filters: PublicationListFilters, page = 1) {
  const params = new URLSearchParams();
  if (filters.type) params.set("type", filters.type);
  if (filters.keyword) params.set("keyword", filters.keyword);
  if (filters.source?.length) params.set("source", filters.source.join(","));
  if (filters.organizationLevel?.length) {
    params.set("organizationLevel", filters.organizationLevel.join(","));
  }
  if (filters.query) params.set("query", filters.query);
  if (filters.fold) params.set("fold", "1");
  if (page > 1) params.set("page", String(page));
  return params.size ? `/news?${params}` : "/news";
}

export function noticeHistoryHref(keyword: string) {
  return publicationListHref({ type: "notice", keyword, fold: true });
}

/** Only the public lists can be detail page return destinations. */
export function publicationReturnHref(
  from: string | null,
  type?: PublicationListFilters["type"],
) {
  const fallback = publicationListHref({ type });
  if (!from || !["/news", "/news/campus"].includes(from.split("?")[0]))
    return fallback;
  const target = new URL(from, "https://publication.invalid");
  if (target.pathname !== "/news" && target.pathname !== "/news/campus")
    return fallback;
  return `${target.pathname}${target.search}`;
}

export function publicationDetailHref(id: string, from: string) {
  const params = new URLSearchParams({ from: publicationReturnHref(from) });
  return `/news/${encodeURIComponent(id)}?${params}`;
}
