import BellIcon from "@lucide/svelte/icons/bell";
import LandmarkIcon from "@lucide/svelte/icons/landmark";
import SunriseIcon from "@lucide/svelte/icons/sunrise";
import { modelIcons } from "#lib/model-icons.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import { publicationReturnHref } from "@/features/publications/lib/publication-page-navigation";
import { WORKSPACE_NOTIFICATIONS_PATH } from "@/features/workspace/lib/workspace-nav";
import { detailNavigation } from "./detail-navigation";
import {
  buildSettingsNavGroups,
  buildShellNavGroups,
  buildYoungNavGroups,
  type ShellNavViewer,
} from "./navigation";
import type { ShellLink, ShellNavGroup } from "./types";

type Context = Parameters<typeof buildShellNavGroups>[2];
export type PrimaryDestination =
  | "workspace"
  | "calendar"
  | "campus"
  | "activities";
/** Exact exceptions precede the personal-workspace and public catalog prefixes. */
export function primaryDestination(
  pathname: string,
): PrimaryDestination | null {
  if (
    pathname === "/workspace/uploads" ||
    pathname.startsWith("/workspace/uploads/") ||
    pathname === "/account" ||
    pathname.startsWith("/account/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  )
    return null;
  if (pathname === "/workspace/calendar") return "calendar";
  if (
    pathname === "/" ||
    pathname === "/workspace" ||
    pathname.startsWith("/workspace/")
  )
    return "workspace";
  if (
    pathname === "/catalog/young-events" ||
    pathname.startsWith("/catalog/young-events/")
  )
    return "activities";
  if (
    pathname === "/campus" ||
    pathname.startsWith("/catalog/") ||
    pathname === "/news" ||
    pathname.startsWith("/news/")
  )
    return "campus";
  return null;
}

export function buildPrimaryDestinations(
  copy: LayoutCopy,
  viewer: ShellNavViewer,
  loading = false,
): ShellLink[] {
  const labels = copy.shell.primaryDestinations;
  return [
    { id: "workspace", href: "/", icon: SunriseIcon, label: labels.workspace },
    {
      id: "calendar",
      href: viewer?.signedIn
        ? "/workspace/calendar"
        : "/account/sign-in?callbackUrl=%2Fworkspace%2Fcalendar",
      icon: modelIcons.calendar,
      label: labels.calendar,
      ...(loading ? { disabledReason: copy.shell.loading } : {}),
    },
    { id: "campus", href: "/campus", icon: LandmarkIcon, label: labels.campus },
    {
      id: "activities",
      href: "/catalog/young-events",
      icon: modelIcons.activity,
      label: labels.activities,
    },
  ];
}

/** Collections remain available; a deeper entity or matching query row owns page current. */
export function isCurrentScopeLink(
  link: ShellLink,
  links: readonly ShellLink[],
  isActive: (link: ShellLink) => boolean,
) {
  if (!isActive(link)) return false;
  const target = new URL(link.href, "https://navigation.invalid");
  const path = target.pathname;
  return !links.some((candidate) => {
    if (candidate.href === link.href || !isActive(candidate)) return false;
    const child = new URL(candidate.href, "https://navigation.invalid");
    if (child.pathname === path)
      return (
        (!target.hash && Boolean(candidate.detail)) ||
        (target.searchParams.size === 0 && child.searchParams.size > 0)
      );
    return child.pathname.startsWith(`${path.replace(/\/$/, "")}/`);
  });
}

export function flattenLinks(links: ShellLink[]): ShellLink[] {
  return links.flatMap((link) => [link, ...flattenLinks(link.items ?? [])]);
}

/** Keep the four primary destinations in mobile order and nest local choices in place. */
export function buildSidebarNavigation(
  copy: LayoutCopy,
  viewer: ShellNavViewer,
  context: Context,
  loading = false,
) {
  const groups = buildShellNavGroups(copy, viewer, context);
  const links = (id: string) =>
    groups.find((group) => group.id === id)?.links ?? [];
  const primary = buildPrimaryDestinations(copy, viewer, loading);
  const [workspace, calendar, campus, activities] = primary;
  const day = links("day");
  const personalCalendar = day.find((link) => link.id === "calendar");
  if (personalCalendar && !loading) {
    calendar.badge = personalCalendar.badge;
    calendar.badgeLabel = personalCalendar.badgeLabel;
  }
  const personal = day.filter((link) => link.id !== "calendar");
  // A section can have its own Homework and Exams links in the same landmark.
  if (context.pageData.shellDetail === "section") {
    for (const link of personal) {
      if (link.id === "homeworks" || link.id === "exams")
        link.ariaLabel = `${workspace.label} · ${link.label}`;
    }
  }
  if (viewer?.signedIn) {
    const badge = context.navigation?.unreadActivityNotificationsCount;
    personal.push({
      href: WORKSPACE_NOTIFICATIONS_PATH,
      label: copy.shell.inboxLabel,
      icon: BellIcon,
      badge,
      badgeLabel: badge
        ? copy.shell.inboxUnread.replace("{count}", String(badge))
        : undefined,
    });
  }
  const { pathname, pageData, search } = context;
  const detail = detailNavigation(pageData, pathname, copy, search);
  const catalog = [...links("courses"), ...links("campus")].map((link) => {
    if (detail?.collection.href === link.href)
      return { ...link, items: [{ ...detail.current, icon: link.icon }] };
    return link;
  });
  const [list, calendarView, organizers] = buildYoungNavGroups(
    copy,
    pathname,
    pageData,
  )[0].links;
  if (
    pathname === "/workspace/uploads" ||
    pathname.startsWith("/workspace/uploads/")
  )
    personal.push(...links("account").filter((link) => link.id === "uploads"));

  const sidebar: ShellNavGroup[] = [
    {
      id: "primary",
      label: copy.shell.primaryNavigation,
      links: [
        { ...workspace, items: personal },
        calendar,
        { ...campus, items: catalog },
        {
          ...activities,
          items: [...(list.items ?? []), calendarView, organizers],
        },
      ],
    },
  ];
  if (
    viewer?.signedIn &&
    (pathname === "/account/settings" ||
      pathname.startsWith("/account/settings/"))
  )
    sidebar.push(...buildSettingsNavGroups(copy));
  if (pathname.startsWith("/usage/"))
    sidebar.push(...groups.filter((group) => group.id === "apps"));
  if (pathname === "/admin" || pathname.startsWith("/admin/"))
    sidebar.push(...groups.filter((group) => group.id === "admin"));
  const from = pageData.publication
    ? publicationReturnHref(new URLSearchParams(search).get("from"))
    : undefined;
  return { primary, sidebar, backHref: from === "/news" ? undefined : from };
}
