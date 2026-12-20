/** Every list value denotes a relationship. Absence means the public directory. */
export const directoryLists = {
  "/catalog/sections": ["saved"],
  "/catalog/courses": ["saved"],
  "/catalog/teachers": ["saved"],
  "/catalog/young-events": ["saved"],
  "/catalog/young-organizers": ["saved"],
  "/catalog/rooms": ["saved"],
  "/catalog/links": ["pinned"],
  "/news": ["saved"],
  "/search": ["saved"],
} as const;
export type Directory = keyof typeof directoryLists;
export type DirectoryList = (typeof directoryLists)[Directory][number];
export const savedSectionsPath = "/catalog/sections?list=saved";
export const savedEventsPath = "/catalog/young-events?list=saved";
export const savedOrganizersPath = "/catalog/young-organizers?list=saved";
export const savedSearchPath = "/search?list=saved";

export function isDirectoryPath(pathname: string) {
  return (
    Object.hasOwn(directoryLists, pathname) ||
    /^\/catalog\/(?:courses|teachers)\/[^/]+\/sections$/.test(pathname) ||
    pathname === "/catalog/young-events/calendar"
  );
}

/** Check before reading the edge, server or tab cache, including malformed lists. */
export function hasPersonalList(params: URLSearchParams) {
  return params.has("list") || params.has("sections.list");
}

export function directoryHref(
  url: Pick<URL, "pathname" | "search">,
  changes: Record<string, string | number | null | undefined>,
) {
  const query = new URLSearchParams(url.search);
  query.delete("page");
  for (const [key, value] of Object.entries(changes)) {
    if (value == null || value === "") query.delete(key);
    else query.set(key, String(value));
  }
  return query.size ? `${url.pathname}?${query}` : url.pathname;
}

/** Legacy pages are permanent aliases and cannot override their original scope. */
export function legacyCollectionHref(url: URL) {
  const query = new URLSearchParams(url.search);
  let destination = savedSectionsPath;
  if (url.pathname.endsWith("/activities")) {
    const view = query.get("view");
    if (view === "notifications") {
      destination = "/workspace/notifications";
    } else if (view === "organizers" || query.get("manage") === "organizers") {
      destination = savedOrganizersPath;
      const page =
        query.get("organizerPage") ??
        (view === "organizers" ? query.get("page") : null);
      query.delete("page");
      if (page) query.set("page", page);
    } else {
      destination = savedEventsPath;
      query.set("include", "organizers");
    }
    query.delete("manage");
    query.delete("view");
    query.delete("organizerPage");
  }
  query.delete("list");
  const target = new URL(destination, url.origin);
  for (const [key, value] of query) target.searchParams.append(key, value);
  return target.pathname + target.search;
}
