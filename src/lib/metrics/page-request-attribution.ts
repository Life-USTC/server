import { academicEntityPath } from "@/features/catalog/lib/academic-detail-path";
import { isCatalogDetailTab } from "@/features/catalog/lib/catalog-detail-tab";
import { isSectionDetailTab } from "@/features/section-detail/lib/section-detail-tab";

export const PAGE_DATA_SUFFIX = "/__data.json";

/** A data request observes its page. An API segment with the same name is literal. */
export function observedPagePath(pathname: string) {
  return !pathname.startsWith("/api/") && pathname.endsWith(PAGE_DATA_SUFFIX)
    ? pathname.slice(0, -PAGE_DATA_SUFFIX.length) || "/"
    : pathname;
}

export function observedCatalogPage(path: string) {
  const page = /^\/catalog\/(courses|sections|teachers)(\/|$)/.exec(path);
  if (!page) return null;
  const detail = page[2] === "/";
  if (detail && !academicEntityPath(path)) return null;
  return {
    collection: page[1] as "courses" | "sections" | "teachers",
    detail,
  };
}

export type PageSsrClass = "dynamic-ssr" | "public-ssr";

export type PageAuthSignalPresence = "absent" | "present";

export type PageCatalogDetailTab =
  | "schedule"
  | "calendar"
  | "comments"
  | "exams"
  | "homework"
  | "introduction"
  | "not_applicable"
  | "overview"
  | "sections"
  | "teachers";

export function classifyPageSsrClass(publicSsr: boolean): PageSsrClass {
  return publicSsr ? "public-ssr" : "dynamic-ssr";
}

export function classifyPageAuthSignalPresence(
  hasAuthSignal: boolean,
): PageAuthSignalPresence {
  return hasAuthSignal ? "present" : "absent";
}

export function resolvePageCatalogDetailTab(
  routeId: string | null,
): PageCatalogDetailTab {
  const match = routeId?.match(
    /^\/catalog\/(sections|courses|teachers)\/\[(?:jwId|id)\](?:\/(\w+))?$/,
  );
  if (!match) return "not_applicable";
  const tab = match[2] ?? "introduction";
  if (match[1] === "sections")
    return isSectionDetailTab(tab) ? tab : "not_applicable";
  return isCatalogDetailTab(tab) ? tab : "not_applicable";
}
