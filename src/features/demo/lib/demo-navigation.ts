import { academicEntityPath } from "@/features/catalog/lib/academic-detail-path";
import type { ShellLink } from "@/lib/components/shell/types";
import { homeSources } from "./demo-home-sources";
import { isDemoNewsId } from "./demo-news-ids";
import { isDemoYoungId, isDemoYoungOrganizerId } from "./demo-young-ids";

/** Presentation capabilities only; the server request boundary remains authoritative. */
export function isDemoNavigationDestination(href: string) {
  if (Object.values(homeSources).includes(href)) return true;
  const path = href.split("?", 1)[0];
  if (path === "/news" || path === "/catalog/young-events/calendar")
    return true;
  if (href.startsWith("/api/docs/tag/")) return true;
  if (href.startsWith("/news/") && isDemoNewsId(href.slice("/news/".length)))
    return true;
  if (
    href.startsWith("/catalog/young-events/organizers/") &&
    isDemoYoungOrganizerId(
      href.slice("/catalog/young-events/organizers/".length),
    )
  )
    return true;
  if (
    href.startsWith("/catalog/young-events/") &&
    isDemoYoungId(href.slice("/catalog/young-events/".length))
  )
    return true;
  return [
    "/campus",
    "/terms",
    "/privacy",
    "/guides/markdown-support",
    "/community/comments/guide",
    "/usage/mobile",
    "/usage/bot",
    "/usage/cli",
    "/usage/mcp",
    "/usage/mcp?client=claude",
    "/usage/mcp?client=other",
    "/api/docs",
    "/api-docs",
    "/catalog/young-events",
    "/catalog/young-events/organizers",
    "/",
    "/search",
    "/workspace/todos",
    "/workspace/subscriptions",
    "/workspace/subscriptions/activities",
    "/workspace/subscriptions/activities?view=events",
    "/workspace/subscriptions/activities?view=organizers",
    "/workspace/subscriptions/activities?view=notifications",
    "/workspace/subscriptions/activities?view=notifications&unread=true",
    "/workspace/homeworks",
    "/workspace/exams",
    "/workspace/calendar",
    "/news/sources",
    "/catalog/rooms",
    "/catalog/rooms/DEMO-101",
    "/catalog/rooms/DEMO-1",
    "/catalog/rooms/DEMO-NONE",
    "/catalog/links",
    "/catalog/weather",
    "/catalog/bus",
    "/catalog/bus/map",
    "/catalog/courses",
    "/catalog/sections",
    "/catalog/teachers",
    "/catalog/courses/920001",
    "/catalog/courses/920002",
    "/catalog/courses/920003",
    "/catalog/sections/910001",
    "/catalog/sections/910002",
    "/catalog/sections/910003",
    "/catalog/teachers/401",
    "/catalog/teachers/402",
    "/account/settings/profile",
  ].includes(href);
}

export function demoNavigationLink<Link extends ShellLink>(
  link: Link,
  reason: string,
  currentPathname?: string,
): Link {
  const items = link.items?.map((item) =>
    demoNavigationLink(item, reason, currentPathname),
  );
  const destination = link.detail ? link.href.split(/[?#]/, 1)[0] : link.href;
  // A rendered catalog record can come from the public demo snapshot as well.
  const recordPath = academicEntityPath(destination);
  const currentRecord =
    recordPath !== null &&
    currentPathname !== undefined &&
    recordPath === academicEntityPath(currentPathname);
  if (!currentRecord && !isDemoNavigationDestination(destination))
    return { ...link, items, disabledReason: reason };
  return {
    ...link,
    items,
  };
}
