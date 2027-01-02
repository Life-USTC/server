import { noticeKeyword } from "@/lib/api/schemas/notice-keywords";
import type { PublicationListFilters } from "../components/publication-component-types";

type PublicationType = NonNullable<PublicationListFilters["type"]>;

export function publicationScene(
  pathname: string,
): PublicationType | undefined {
  if (pathname === "/notices" || pathname.startsWith("/notices/"))
    return "notice";
  if (pathname === "/news" || pathname.startsWith("/news/")) return "news";
}

export function publicationScenePath(type?: PublicationType) {
  return type === "notice" ? "/notices" : "/news";
}

export function canonicalPublicationListPath(
  url: Pick<URL, "pathname" | "search">,
) {
  const { pathname, search } = url;
  if (pathname === "/news/campus" || pathname === "/notices/updates")
    return `/notices/updates${search}`;
  const type = publicationScene(pathname);
  if (!type) return pathname + search;
  const params = new URLSearchParams(search);
  // The previous campus map linked to the notice list using its localized tab name.
  const mapNotice = pathname === "/news" && params.get("kind") === "通知";
  if (!params.has("type") && !mapNotice) return pathname + search;
  if (mapNotice) params.delete("kind");
  const legacy = params.get("type") ?? (mapNotice ? "notice" : type);
  const base = publicationScenePath(
    legacy === "news" || legacy === "notice" ? legacy : type,
  );
  const path = base + pathname.slice(publicationScenePath(type).length);
  params.delete("type");
  return params.size ? `${path}?${params}` : path;
}

export function publicationListHref(filters: PublicationListFilters, page = 1) {
  const params = new URLSearchParams();
  if (filters.keyword) params.set("keyword", filters.keyword);
  if (filters.source?.length) params.set("source", filters.source.join(","));
  if (filters.organizationLevel?.length) {
    params.set("organizationLevel", filters.organizationLevel.join(","));
  }
  if (filters.query) params.set("query", filters.query);
  if (filters.fold) params.set("fold", "1");
  if (page > 1) params.set("page", String(page));
  const path = publicationScenePath(filters.type);
  return params.size ? `${path}?${params}` : path;
}

export function publicationKeywords(terms: string[]) {
  const unique = new Map<string, string>();
  for (const label of terms) {
    const keyword = noticeKeyword.safeParse(label).data;
    if (keyword && !unique.has(keyword)) unique.set(keyword, label.trim());
    if (unique.size === 5) break;
  }
  return [...unique].map(([keyword, label]) => ({ keyword, label }));
}

export function noticeHistoryHref(keyword: string) {
  return publicationListHref({ type: "notice", keyword, fold: true });
}

export function noticeFollowHref(keyword?: string) {
  const path = "/workspace/notice-keywords";
  return keyword ? `${path}?keyword=${encodeURIComponent(keyword)}` : path;
}

function publicationListReturn(from?: string | null) {
  if (!from) return;
  const path = from.split("?")[0];
  if (
    path !== "/news" &&
    path !== "/notices" &&
    path !== "/news/campus" &&
    path !== "/notices/updates"
  )
    return;
  const target = new URL(from, "https://publication.invalid");
  return canonicalPublicationListPath(target);
}

/** Only the public lists can be detail page return destinations. */
export function publicationReturnHref(
  from?: string | null,
  type?: PublicationType,
) {
  return publicationListReturn(from) ?? publicationScenePath(type);
}

export function publicationDetailHref(
  id: string,
  from?: string | null,
  type?: PublicationType,
) {
  const back = publicationListReturn(from);
  const path = publicationScenePath(
    type ?? (back ? publicationScene(back.split("?")[0]) : undefined),
  );
  const detail = `${path}/${encodeURIComponent(id)}`;
  return back ? `${detail}?${new URLSearchParams({ from: back })}` : detail;
}
