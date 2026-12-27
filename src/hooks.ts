import type { Reroute } from "@sveltejs/kit/hooks";

// Keep one route tree per resource. Loaders use the original URL to choose
// the publication scene and retain the reader's filters on navigation.
export const reroute: Reroute = ({ url }) => {
  const path = url.pathname;
  if (path === "/activities" || path.startsWith("/activities/"))
    return `/catalog/young-events${path.slice("/activities".length)}`;
  if (path === "/notices/updates") return "/news/campus";
  if (path === "/notices" || path.startsWith("/notices/"))
    return `/news${path.slice("/notices".length)}`;
};
