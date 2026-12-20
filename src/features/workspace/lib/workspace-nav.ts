import { joinedSectionsPath } from "@/lib/navigation/directory";
/**
 * Tabs served by the dynamic `/workspace/[tab]` route.
 * Joined sections are a scoped view of the section directory.
 */
export const workspaceTabIds = [
  "overview",
  "calendar",
  "homeworks",
  "todos",
  "exams",
] as const;

export type WorkspaceTabId = (typeof workspaceTabIds)[number];

/** Static-route workspace section excluded from `[tab]`. */
export const WORKSPACE_SUBSCRIPTIONS_SECTION = "subscriptions" as const;

export const workspaceNavTabIds = [
  ...workspaceTabIds,
  WORKSPACE_SUBSCRIPTIONS_SECTION,
] as const;

export type WorkspaceNavTabId = (typeof workspaceNavTabIds)[number];

export const WORKSPACE_SUBSCRIPTIONS_PATH = joinedSectionsPath;

const workspaceTabIdSet = new Set<string>(workspaceTabIds);
const workspaceNavTabIdSet = new Set<string>(workspaceNavTabIds);
export const WORKSPACE_NOTIFICATIONS_PATH = "/workspace/notifications";

/**
 * Permanent compatibility for bookmarked `?tab=` query URLs from the pre-semantic
 * workspace shell. Supported entry points:
 * - `/`: `homeTabCompatibilityRedirectHref` (catalog + workspace tabs), for every
 *   visitor alike — `/` is the one home and no longer forwards a signed-in
 *   viewer anywhere, so this redirect is viewer-independent and stays cacheable.
 * - `/workspace`: `workspaceTabCompatibilityRedirectHref` (308 to the canonical destination)
 *
 * Unrecognized `tab` values are ignored on `/` (home stays put) or fall back
 * to overview on `/workspace`. There is no sunset date; redirects stay until traffic
 * metrics justify removal.
 */
function legacyTabPath(tab: string | null) {
  if (tab === "bus" || tab === "links") return `/catalog/${tab}`;
  if (tab === "notifications") return WORKSPACE_NOTIFICATIONS_PATH;
  return tab && workspaceNavTabIdSet.has(tab)
    ? workspacePathForNavTab(tab as WorkspaceNavTabId)
    : null;
}

function workspacePathForNavTab(tab: WorkspaceNavTabId) {
  if (tab === "overview") return "/";
  return tab === WORKSPACE_SUBSCRIPTIONS_SECTION
    ? WORKSPACE_SUBSCRIPTIONS_PATH
    : `/workspace/${tab}`;
}

function appendSearch(pathname: string, query: URLSearchParams) {
  if (pathname === joinedSectionsPath) {
    query.delete("list");
    return query.size
      ? `${joinedSectionsPath}&${query.toString()}`
      : joinedSectionsPath;
  }
  const search = query.toString();
  return `${pathname}${search ? `?${search}` : ""}`;
}

function queryWithoutTab(url: URL) {
  const query = new URLSearchParams(url.searchParams);
  query.delete("tab");
  return query;
}

export function isWorkspaceTab(
  value: string | null | undefined,
): value is WorkspaceTabId {
  return Boolean(value && workspaceTabIdSet.has(value));
}

export function workspaceTabHref(
  id: WorkspaceNavTabId,
  params: Record<string, string | number | null | undefined> = {},
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") {
      query.set(key, String(value));
    }
  }
  return appendSearch(workspacePathForNavTab(id), query);
}

export function todoIdFromHash(hash: string) {
  const ids = new URLSearchParams(hash.slice(1)).getAll("todo");
  // Treat ambiguous links like empty ones. A missing parameter opens the list.
  return ids.length > 1 ? "" : (ids[0] ?? null);
}

export function todoDetailHash(id: string | null, hash = "") {
  // Retain unrelated anchors verbatim, including a bare #section.
  const parts = hash
    .slice(1)
    .split("&")
    .filter((part) => part && !new URLSearchParams(part).has("todo"));
  if (id !== null) parts.push(new URLSearchParams({ todo: id }).toString());
  return parts.length ? `#${parts.join("&")}` : "";
}

// Keep the private selection in the fragment, outside navigation requests.
export function todoDetailHref(id: string) {
  return workspaceTabHref("todos") + todoDetailHash(id);
}

export function homeTabCompatibilityRedirectHref(url: URL) {
  const path = legacyTabPath(url.searchParams.get("tab"));
  return path ? appendSearch(path, queryWithoutTab(url)) : null;
}

export function workspaceTabCompatibilityRedirectHref(
  url: URL,
  method = "GET",
) {
  if (
    (method !== "GET" && method !== "HEAD") ||
    url.pathname !== "/workspace"
  ) {
    return null;
  }
  return (
    homeTabCompatibilityRedirectHref(url) ??
    appendSearch("/", queryWithoutTab(url))
  );
}
