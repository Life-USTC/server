export const SECTION_DETAIL_TAB_QUERY = "tab";

export const sectionDetailNavigationTabs = [
  "timeline",
  "exams",
  "homework",
  "schedule",
] as const;

// Old view links opened the first table or the homework list. Explicit anchors win.
export function legacySectionTableTarget(url: {
  hash?: string;
  searchParams?: Pick<URLSearchParams, "get">;
}) {
  if (url.hash && url.hash !== "#arrangements") return null;
  if (url.searchParams?.get("homeworkView") === "list") return "homework";
  return url.searchParams?.get("view") === "table" ? "exams" : null;
}

export function sectionTableAnchor(hash?: string) {
  if (hash === "#homework") return "homework";
  if (hash === "#exams" || hash?.startsWith("#exam-")) return "exams";
  if (
    hash === "#schedule" ||
    hash === "#calendar" ||
    hash?.startsWith("#schedule-")
  )
    return "schedule";
  return null;
}
export type SectionDetailTab =
  | Exclude<(typeof sectionDetailNavigationTabs)[number], "timeline">
  | "calendar"
  | "introduction"
  | "comments"
  | "overview"
  | "teachers";
const sectionDetailTabSet = new Set<string>([
  ...sectionDetailNavigationTabs.filter((tab) => tab !== "timeline"),
  "calendar",
  "introduction",
  "comments",
  "overview",
  "teachers",
]);

export function isSectionDetailTab(
  value: string | null | undefined,
): value is SectionDetailTab {
  return value != null && sectionDetailTabSet.has(value);
}

export function sectionDetailPagePath(
  jwId: number | string,
  tab?: SectionDetailTab,
) {
  const root = `/catalog/sections/${jwId}`;
  return tab ? `${root}#${tab === "calendar" ? "schedule" : tab}` : root;
}

export function sectionDetailHomeworkPath(
  jwId: number | string,
  options?: { homeworkId?: number | string },
) {
  const params = new URLSearchParams();
  if (options?.homeworkId != null) {
    params.set("homeworkId", String(options.homeworkId));
  }
  const search = params.toString();
  return search
    ? `/catalog/sections/${jwId}?${search}`
    : sectionDetailPagePath(jwId, "homework");
}

function appendSearchParamsPreserving(from: URL, to: URL) {
  for (const [key, value] of from.searchParams) {
    if (key === SECTION_DETAIL_TAB_QUERY) continue;
    to.searchParams.append(key, value);
  }
}

export function resolveSectionDetailTabQueryRedirect(request: Request) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const url = new URL(request.url);
  if (!/^\/catalog\/sections\/[1-9]\d*\/?$/.test(url.pathname)) return null;

  const tabParam = url.searchParams.get(SECTION_DETAIL_TAB_QUERY);
  if (!tabParam) return null;

  const jwId = url.pathname.split("/")[3];
  const redirectUrl = new URL(
    sectionDetailPagePath(
      jwId,
      isSectionDetailTab(tabParam) ? tabParam : undefined,
    ),
    url.origin,
  );
  appendSearchParamsPreserving(url, redirectUrl);
  return redirectUrl.pathname + redirectUrl.search + redirectUrl.hash;
}
