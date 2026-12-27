import HouseIcon from "@lucide/svelte/icons/house";
import RssIcon from "@lucide/svelte/icons/rss";
import ShapesIcon from "@lucide/svelte/icons/shapes";
import { buildSignInPageUrl } from "#lib/auth/auth-routing.js";
import { modelIcons } from "#lib/model-icons.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import {
  publicationReturnHref,
  publicationScene,
  publicationScenePath,
} from "@/features/publications/lib/publication-page-navigation";
import { detailNavigation } from "./detail-navigation";
import {
  buildSettingsNavGroups,
  buildShellNavGroups,
  isShellLinkActive,
  type ShellNavViewer,
  shellNavigationPath,
} from "./navigation";
import { currentNewsItem, currentPublicationType } from "./shell-nav-helpers";
import type { ShellLink, ShellNavGroup } from "./types";

type Context = Parameters<typeof buildShellNavGroups>[2];
const areaIcons = {
  day: modelIcons.calendar,
  courses: modelIcons.section,
  activities: modelIcons.news,
  campus: ShapesIcon,
} as const;
type Area = keyof typeof areaIcons;

export function isCurrentScopeLink(
  link: ShellLink,
  links: readonly ShellLink[],
  isActive: (link: ShellLink) => boolean,
) {
  if (!isActive(link)) return false;
  const target = new URL(link.href, "https://navigation.invalid");
  return !links.some((candidate) => {
    if (candidate.href === link.href || !isActive(candidate)) return false;
    const child = new URL(candidate.href, target);
    if (child.pathname === target.pathname)
      return !target.search && !!child.search;
    return child.pathname.startsWith(`${target.pathname}/`);
  });
}

export function flattenLinks(links: ShellLink[]): ShellLink[] {
  return links.flatMap((link) => [link, ...flattenLinks(link.items ?? [])]);
}

// Keep the shared filters on sibling views without carrying pagination,
// detail links or a saved-only scope into a public calendar.
function directoryView(link: ShellLink, url: URL, keys: string[]): ShellLink {
  const params = new URLSearchParams();
  for (const [name, value] of url.searchParams) {
    if (keys.includes(name)) params.append(name, value);
  }
  return params.size ? { ...link, href: `${link.href}?${params}` } : link;
}

/**
 * The phone destination is the first module in each group. Group titles
 * need no redirecting URL. Only a module owns its records and local views.
 */
export function buildSidebarNavigation(
  copy: LayoutCopy,
  viewer: ShellNavViewer,
  context: Context,
  loading = false,
) {
  const groups = buildShellNavGroups(copy, viewer, context);
  const { pathname, pageData, search } = context;
  const url = new URL("https://navigation.invalid");
  url.pathname = pathname;
  url.search = search ?? "";
  const labels = copy.shell.primaryDestinations;
  const home: ShellLink = {
    id: "home",
    href: "/",
    icon: HouseIcon,
    label: labels.home,
  };
  const sidebar: ShellNavGroup[] = [
    { id: "primary", label: labels.home, links: [home] },
  ];
  const primary = [home];
  const breadcrumbs: ShellLink[] = [];
  const peers: ShellLink[] = [];
  let activeArea: Area | "home" | null = pathname === "/" ? "home" : null;
  let local: ShellLink[] = [];
  if (activeArea === "home") breadcrumbs.push(home);
  const detail = detailNavigation(pageData, pathname, copy, search);
  for (const group of groups) {
    if (!group.id || !Object.hasOwn(areaIcons, group.id)) continue;
    const area = group.id as Area;
    const links = group.links.map(({ items: _local, ...link }) => {
      if (area === "courses" && viewer?.signedIn)
        return { ...link, href: `${link.href}?list=saved` };
      if (area !== "day" || viewer?.signedIn) return link;
      return loading
        ? { ...link, disabledReason: copy.shell.loading }
        : { ...link, href: buildSignInPageUrl(link.href) };
    });
    sidebar.push({ ...group, links });
    const first = links[0];
    primary.push({
      id: area,
      icon: areaIcons[area],
      label: labels[area],
      href: first.href,
      disabledReason: first.disabledReason,
    });

    const path = shellNavigationPath(url);
    const scene = publicationScene(path);
    if (area === "activities" && scene) {
      activeArea = area;
      const article = currentNewsItem(pathname, pageData);
      const type = article
        ? (currentPublicationType(pageData) ?? scene)
        : scene;
      const sceneRoot = publicationScenePath(type);
      const listUrl = article
        ? new URL(
            publicationReturnHref(url.searchParams.get("from"), type),
            url,
          )
        : url;
      const listPath = shellNavigationPath(listUrl);
      const owner = links.find((link) => link.href === sceneRoot);
      if (!owner) continue;
      const shared = [
        "query",
        "source",
        "organizationLevel",
        "keyword",
        "fold",
      ];
      const list = directoryView(owner, listUrl, [
        ...shared,
        "list",
        "search",
        ...(listPath === sceneRoot ? ["page"] : []),
      ]);
      const sources = directoryView(
        {
          href: `${sceneRoot}/sources`,
          icon: RssIcon,
          label: copy.nav.newsSources,
        },
        listUrl,
        shared,
      );
      const updates = directoryView(
        {
          href: "/notices/updates",
          icon: modelIcons.calendar,
          label: copy.nav.campusUpdates,
        },
        listUrl,
        listPath === "/notices/updates"
          ? ["view", "kind", "query", "page"]
          : ["query"],
      );
      const listTab = { ...list, label: copy.nav.publicationList };
      local =
        type === "notice" ? [listTab, updates, sources] : [listTab, sources];
      breadcrumbs.push({ label: group.label, href: "" }, list);
      if (listPath === "/notices/updates") breadcrumbs.push(updates);
      if (article) breadcrumbs.push(article);
      else if (path === `${sceneRoot}/sources`) breadcrumbs.push(sources);
      if (!article) peers.push(...links);
      continue;
    }

    const owner = group.links.find((link) => isShellLinkActive(link, url));
    if (!owner) continue;
    activeArea = area;
    const children = owner.items ?? [];
    const record =
      detail?.current ??
      children
        .flatMap((link) => link.items ?? [])
        .find((item) => item.href === path);
    const child = children.find(
      (item) => item.href === path && item.href !== owner.href,
    );
    const parent = links.find((link) => link.id === owner.id) ?? owner;
    breadcrumbs.push({ label: group.label, href: "" }, parent);
    if (record) breadcrumbs.push(record);
    else if (child) breadcrumbs.push(child);
    if (!record && ((!child && owner.href === path) || area === "activities"))
      peers.push(...links);
    if (owner.id === "youngEvents") {
      local = children.map((link) => {
        if (
          !record &&
          link.href !== "/catalog/young-organizers" &&
          pathname !== "/catalog/young-organizers"
        ) {
          if (link.href === path) return { ...link, href: path + url.search };
          return directoryView(link, url, [
            "search",
            "module",
            "activityLevel",
            "category",
            "organizerId",
            "organizationId",
            "active",
            "timeBasis",
            "source",
          ]);
        }
        return link;
      });
    }
  }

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
  if (pathname === "/search")
    breadcrumbs.push({ href: "/search", label: copy.globalSearch.title });
  if (pathname === "/campus")
    breadcrumbs.push({ href: "/campus", label: labels.directory });
  if (pathname === "/workspace/uploads")
    breadcrumbs.push({ href: pathname, label: copy.nav.uploads });
  if (
    [
      "/workspace/notifications",
      "/workspace/notice-keywords",
      "/workspace/campus",
      "/workspace/reminders",
    ].includes(pathname)
  )
    breadcrumbs.push({ href: pathname, label: copy.shell.inboxLabel });
  if (pathname === "/campus/map")
    breadcrumbs.splice(
      0,
      breadcrumbs.length,
      { href: "/campus", label: labels.directory },
      { href: pathname, label: copy.nav.campusMap },
    );
  return { primary, sidebar, activeArea, breadcrumbs, peers, local };
}
