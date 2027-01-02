import { academicEntityPath } from "@/features/catalog/lib/academic-detail-path";
/** Server attestation: every returned layout/page node is a public projection. */
export const PUBLIC_NAVIGATION_HEADER = "x-life-public-navigation";
export const PUBLIC_NAVIGATION_REFRESH_HEADER = "x-life-navigation-refresh";

const PUBLIC_PATHS = new Set([
  "/campus",
  "/catalog/courses",
  "/catalog/exams",
  "/catalog/sections",
  "/catalog/teachers",
  "/catalog/links",
  "/catalog/young-organizers",
  "/search",
  "/news",
  "/news/sources",
  "/notices",
  "/privacy",
  "/terms",
  "/guides/markdown-support",
  "/api-docs",
  "/api/docs",
  "/usage/mobile",
  "/usage/bot",
  "/usage/mcp",
  "/usage/cli",
  "/community/comments/guide",
]);

/** Keep this allowlist limited to routes whose loaders contain no viewer data. */
export function isPublicNavigationPath(pathname: string) {
  if (
    !pathname.startsWith("/") ||
    /[\\?#]/.test(pathname) ||
    pathname.includes("//") ||
    /%2f|%5c/i.test(pathname)
  ) {
    return false;
  }
  try {
    if (
      decodeURIComponent(pathname)
        .split("/")
        .some((segment) => segment === "." || segment === "..")
    ) {
      return false;
    }
  } catch {
    return false;
  }
  if (pathname.endsWith("/")) pathname = pathname.slice(0, -1);
  return (
    PUBLIC_PATHS.has(pathname) ||
    Boolean(academicEntityPath(pathname)) ||
    /^\/catalog\/young-events(?:\/(?:organizers(?:\/[^/]+)?|[^/]+))?$/.test(
      pathname,
    ) ||
    /^\/catalog\/young-organizers\/[^/]+$/.test(pathname) ||
    /^\/(?:news|notices)\/[^/]+$/.test(pathname) ||
    /^\/activities(?:\/[^/]+)?$/.test(pathname) ||
    /^\/community\/users\/[^/]+$/.test(pathname) ||
    pathname.startsWith("/api/docs/")
  );
}

/** Redirects and load errors use HTTP 200 too; only complete data is reusable. */
export function isSuccessfulPublicNavigationData(value: unknown) {
  if (typeof value !== "object" || value === null) return false;
  if (!("type" in value) || value.type !== "data") return false;
  if (!("nodes" in value) || !Array.isArray(value.nodes)) return false;
  return value.nodes.every(
    (node: unknown) =>
      node === null ||
      (typeof node === "object" &&
        "type" in node &&
        (node.type === "skip" ||
          (node.type === "data" &&
            "data" in node &&
            Array.isArray(node.data)))),
  );
}
