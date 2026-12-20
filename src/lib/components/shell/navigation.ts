import AppWindowIcon from "@lucide/svelte/icons/app-window";
import BotIcon from "@lucide/svelte/icons/bot";
import CableIcon from "@lucide/svelte/icons/cable";
import CircleUserIcon from "@lucide/svelte/icons/circle-user";
import CloudSunIcon from "@lucide/svelte/icons/cloud-sun";
import FileTextIcon from "@lucide/svelte/icons/file-text";
import FilesIcon from "@lucide/svelte/icons/files";
import GavelIcon from "@lucide/svelte/icons/gavel";
import LandmarkIcon from "@lucide/svelte/icons/landmark";
import LibraryBigIcon from "@lucide/svelte/icons/library-big";
import MapIcon from "@lucide/svelte/icons/map";
import MessagesSquareIcon from "@lucide/svelte/icons/messages-square";
import PartyPopperIcon from "@lucide/svelte/icons/party-popper";
import RssIcon from "@lucide/svelte/icons/rss";
import SettingsIcon from "@lucide/svelte/icons/settings";
import ShieldCheckIcon from "@lucide/svelte/icons/shield-check";
import SmartphoneIcon from "@lucide/svelte/icons/smartphone";
import SunriseIcon from "@lucide/svelte/icons/sunrise";
import TerminalIcon from "@lucide/svelte/icons/terminal";
import UserCogIcon from "@lucide/svelte/icons/user-cog";
import UserRoundXIcon from "@lucide/svelte/icons/user-round-x";
import WrenchIcon from "@lucide/svelte/icons/wrench";
import type { Component } from "svelte";
import { modelIcons } from "#lib/model-icons.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import type { WorkspaceNavigationSummary } from "#lib/shell/shell-bootstrap.js";
import { activeDetailTab } from "./detail-navigation";
import {
  currentCatalogDetailItem,
  currentNewsItem,
  type ShellCatalogCollection,
} from "./shell-nav-helpers";
import type { ShellLink, ShellNavGroup } from "./types";

export type ShellFeatureId = keyof LayoutCopy["nav"]["hub"]["descriptions"];

export type ShellNavGroupId = keyof LayoutCopy["nav"]["groups"];

export type ShellFeature = ShellLink & {
  description: string;
  id: ShellFeatureId;
};

export type ShellFeatureGroup = {
  features: ShellFeature[];
  id: ShellNavGroupId;
  label: string;
};

export type ShellNavViewer = {
  isAdmin: boolean;
  signedIn: boolean;
} | null;

type FeatureDefinition = Omit<ShellFeature, "description" | "label"> & {
  audience?: "user";
  label: (copy: LayoutCopy["nav"]) => string;
};

const BADGES: Partial<
  Record<ShellFeatureId, keyof Omit<WorkspaceNavigationSummary, "userId">>
> = {
  calendar: "calendarItemsCount",
  exams: "examsCount",
  homeworks: "pendingHomeworksCount",
  todos: "pendingTodosCount",
};

const UsersIcon = modelIcons.organizer;

/**
 * First-level groups carry their own icon so the group row reads like the
 * destination rows it opens, instead of a label that happens to be clickable.
 */
const GROUP_ICONS: Record<ShellNavGroupId, Component> = {
  account: CircleUserIcon,
  activities: PartyPopperIcon,
  admin: WrenchIcon,
  apps: AppWindowIcon,
  campus: LandmarkIcon,
  courses: LibraryBigIcon,
  day: SunriseIcon,
};

const GROUPS: ReadonlyArray<{
  audience: "public" | "user" | "admin";
  features: readonly FeatureDefinition[];
  id: ShellNavGroupId;
}> = [
  {
    audience: "user",
    id: "day",
    features: [
      {
        href: "/workspace/calendar",
        icon: modelIcons.calendar,
        id: "calendar",
        label: (nav) => nav.calendar,
      },
      {
        href: "/workspace/homeworks",
        icon: modelIcons.homework,
        id: "homeworks",
        label: (nav) => nav.homeworks,
      },
      {
        href: "/workspace/todos",
        icon: modelIcons.todo,
        id: "todos",
        label: (nav) => nav.todos,
      },
      {
        href: "/workspace/exams",
        icon: modelIcons.exam,
        id: "exams",
        label: (nav) => nav.exams,
      },
    ],
  },
  {
    audience: "public",
    id: "courses",
    features: [
      {
        href: "/catalog/sections",
        icon: modelIcons.section,
        id: "sections",
        label: (nav) => nav.sections,
      },
      {
        href: "/catalog/courses",
        icon: modelIcons.course,
        id: "courses",
        label: (nav) => nav.courses,
      },
      {
        href: "/catalog/teachers",
        icon: modelIcons.teacher,
        id: "teachers",
        label: (nav) => nav.teachers,
      },
    ],
  },
  {
    audience: "public",
    id: "activities",
    features: [
      {
        href: "/catalog/young-events",
        icon: modelIcons.activity,
        id: "youngEvents",
        label: (nav) => nav.youngEvents,
      },
      {
        href: "/news",
        icon: modelIcons.news,
        id: "news",
        label: (nav) => nav.news,
      },
    ],
  },
  {
    audience: "public",
    id: "campus",
    features: [
      {
        href: "/catalog/bus",
        icon: modelIcons.bus,
        id: "bus",
        label: (nav) => nav.bus,
      },
      {
        href: "/catalog/rooms",
        icon: modelIcons.room,
        id: "rooms",
        label: (nav) => nav.rooms,
      },
      {
        href: "/catalog/links",
        icon: modelIcons.link,
        id: "links",
        label: (nav) => nav.links,
      },
      {
        href: "/catalog/weather",
        icon: CloudSunIcon,
        id: "weather",
        label: (nav) => nav.weather,
      },
    ],
  },
  {
    audience: "user",
    id: "account",
    features: [
      {
        href: "/workspace/uploads",
        icon: FilesIcon,
        id: "uploads",
        label: (nav) => nav.uploads,
      },
      {
        href: "/account/settings/profile",
        icon: SettingsIcon,
        id: "settings",
        label: (nav) => nav.settings,
      },
    ],
  },
  {
    audience: "public",
    id: "apps",
    features: [
      {
        href: "/usage/mobile",
        icon: SmartphoneIcon,
        id: "mobileApp",
        label: (nav) => nav.mobileApp,
      },
      {
        href: "/usage/bot",
        icon: BotIcon,
        id: "prestoBot",
        label: (nav) => nav.prestoBot,
      },
      {
        href: "/usage/mcp",
        icon: CableIcon,
        id: "mcp",
        label: (nav) => nav.mcp,
      },
      {
        href: "/usage/cli",
        icon: TerminalIcon,
        id: "cli",
        label: (nav) => nav.cli,
      },
    ],
  },
  {
    audience: "admin",
    id: "admin",
    features: [
      {
        href: "/admin/users",
        icon: UserCogIcon,
        id: "adminUsers",
        label: (nav) => nav.admin.users,
      },
      {
        href: "/admin/moderation",
        icon: GavelIcon,
        id: "adminModeration",
        label: (nav) => nav.admin.moderation,
      },
      {
        glyph: "key",
        href: "/admin/oauth",
        id: "adminOauth",
        label: (nav) => nav.admin.oauth,
      },
      {
        href: "/admin/bus",
        icon: modelIcons.bus,
        id: "adminBus",
        label: (nav) => nav.admin.bus,
      },
    ],
  },
];

function canSee(
  audience: (typeof GROUPS)[number]["audience"],
  viewer: ShellNavViewer,
) {
  if (audience === "public") return true;
  if (audience === "user") return Boolean(viewer?.signedIn);
  return Boolean(viewer?.signedIn && viewer.isAdmin);
}

/**
 * Complete product inventory for the feature directory and search. The shell
 * uses the same order and links for desktop groups and mobile peers.
 */
export function buildShellFeatureGroups(
  copy: LayoutCopy,
  viewer: ShellNavViewer,
  navigation: WorkspaceNavigationSummary | null = null,
  includeSchedule = false,
): ShellFeatureGroup[] {
  return GROUPS.filter(
    (group) =>
      (includeSchedule && group.id === "day") || canSee(group.audience, viewer),
  ).map((group) => ({
    id: group.id,
    label: copy.nav.groups[group.id],
    features: group.features
      .filter(
        (feature) => !feature.audience || canSee(feature.audience, viewer),
      )
      .map(({ label, audience: _audience, ...feature }) => {
        const badgeKey = BADGES[feature.id];
        const text = label(copy.nav);
        const entry = {
          ...feature,
          ...(badgeKey
            ? { ariaLabel: text, badge: navigation?.[badgeKey] }
            : {}),
          description: copy.nav.hub.descriptions[feature.id],
          label: text,
        };
        return {
          ...entry,
          items: sidebarItems(entry, copy, {
            navigation,
            pageData: {},
            pathname: "",
          }),
        };
      }),
  }));
}

type SidebarContext = {
  search?: string;
  navigation: WorkspaceNavigationSummary | null;
  pageData: Record<string, unknown>;
  pathname: string;
};

function sidebarItems(
  feature: ShellFeature,
  copy: LayoutCopy,
  { pageData, pathname }: SidebarContext,
): ShellLink[] | undefined {
  const items: Array<ShellLink | null> = [];
  switch (feature.id) {
    case "courses":
    case "sections":
    case "teachers": {
      const item = currentCatalogDetailItem(
        feature.href as ShellCatalogCollection,
        pathname,
        pageData,
      );
      if (item) items.push({ ...item, icon: feature.icon });
      break;
    }
    case "rooms": {
      const room = pageData.map;
      if (
        pathname.startsWith("/catalog/rooms/") &&
        room &&
        typeof room === "object" &&
        "code" in room &&
        typeof room.code === "string"
      )
        items.push({ href: pathname, label: room.code, icon: modelIcons.room });
      break;
    }
    case "bus":
      items.push({
        href: "/catalog/bus/map",
        icon: MapIcon,
        label: copy.nav.transitMap,
      });
      break;
    case "settings":
      items.push(...buildSettingsNavGroups(copy)[0].links);
      break;
    case "youngEvents":
      items.push(...buildYoungNavGroups(copy, pathname, pageData)[0].links);
      break;
    case "news": {
      const article = currentNewsItem(pathname, pageData);
      if (article) items.push({ ...article, icon: modelIcons.news });
      items.push({
        icon: RssIcon,
        href: "/news/sources",
        label: copy.nav.newsSources,
      });
      break;
    }
    case "adminModeration":
      for (const queue of [
        "comments",
        "descriptions",
        "homeworks",
        "suspensions",
      ] as const)
        items.push({
          href: `/admin/moderation?tab=${queue}`,
          icon: {
            comments: MessagesSquareIcon,
            descriptions: FileTextIcon,
            homeworks: modelIcons.homework,
            suspensions: UserRoundXIcon,
          }[queue],
          label: copy.nav.admin.queues[queue],
        });
      break;
  }
  const present = items.filter((item): item is ShellLink => item !== null);
  return present.length > 0 ? present : undefined;
}

function toSidebarLink(
  feature: ShellFeature,
  copy: LayoutCopy,
  context: SidebarContext,
): ShellLink {
  const { description, ...link } = feature;
  let badgeLabel: string | undefined;
  if (feature.badge != null && feature.badge > 0) {
    switch (feature.id) {
      case "calendar":
      case "exams":
      case "homeworks":
      case "todos": {
        const hint = copy.shell.discovery.counts[feature.id];
        badgeLabel = `${feature.label}: ${feature.badge} ${hint.unit}. ${hint.description}`;
      }
    }
  }
  return {
    ...link,
    badgeLabel,
    items: sidebarItems(feature, copy, context),
  };
}

export function buildShellNavGroups(
  copy: LayoutCopy,
  viewer: ShellNavViewer,
  context: SidebarContext,
): ShellNavGroup[] {
  return buildShellFeatureGroups(copy, viewer, context.navigation, true).map(
    (group) => ({
      id: group.id,
      icon: GROUP_ICONS[group.id],
      label: group.label,
      links: group.features.map((feature) =>
        toSidebarLink(feature, copy, context),
      ),
    }),
  );
}

export function buildAdminNavGroups(
  copy: LayoutCopy,
  viewer: ShellNavViewer,
  context: SidebarContext,
): ShellNavGroup[] {
  const admin = buildShellFeatureGroups(copy, viewer).find(
    (group) => group.id === "admin",
  );
  if (!admin) return [];
  return [
    {
      id: "admin",
      icon: GROUP_ICONS.admin,
      label: admin.label,
      links: admin.features.map((feature) =>
        toSidebarLink(feature, copy, context),
      ),
    },
  ];
}

function youngEventSidebarItem(
  pathname: string,
  pageData: Record<string, unknown>,
) {
  const match = pathname.match(/^\/catalog\/young-events\/([^/]+)$/);
  if (!match || match[1] === "calendar" || match[1] === "organizers")
    return null;
  const event = pageData.event;
  if (!event || typeof event !== "object") return null;
  const record = event as {
    name?: unknown;
    youngId?: unknown;
  };
  if (typeof record.name !== "string" || record.name.trim() === "") return null;
  if (
    typeof record.youngId === "string" &&
    encodeURIComponent(record.youngId) !== match[1]
  )
    return null;
  return {
    href: pathname,
    label: record.name.trim(),
    icon: modelIcons.activity,
  };
}

function youngOrganizerSidebarItem(
  pathname: string,
  pageData: Record<string, unknown>,
): ShellLink | null {
  const match = pathname.match(/^\/catalog\/young-organizers\/([^/]+)$/);
  const organizer = pageData.organizer;
  if (!match || !organizer || typeof organizer !== "object") return null;
  const record = organizer as { id?: unknown; name?: unknown };
  if (typeof record.name !== "string" || !record.name.trim()) return null;
  if (
    typeof record.id !== "string" ||
    encodeURIComponent(record.id) !== match[1]
  )
    return null;
  return {
    href: pathname,
    label: record.name.trim(),
    icon: modelIcons.organizer,
  };
}

export function buildYoungNavGroups(
  copy: LayoutCopy,
  pathname: string,
  pageData: Record<string, unknown>,
): ShellNavGroup[] {
  const currentEvent = youngEventSidebarItem(pathname, pageData);
  const currentOrganizer = youngOrganizerSidebarItem(pathname, pageData);
  return [
    {
      id: "young",
      icon: PartyPopperIcon,
      label: copy.nav.youngEvents,
      links: [
        {
          href: "/catalog/young-events",
          id: "youngActivities",
          icon: modelIcons.activity,
          items: currentEvent ? [currentEvent] : undefined,
          label: copy.nav.youngActivities,
        },
        {
          href: "/catalog/young-events/calendar",
          id: "youngCalendar",
          icon: modelIcons.calendar,
          label: copy.nav.youngCalendar,
        },
        {
          href: "/catalog/young-organizers",
          id: "youngOrganizers",
          icon: UsersIcon,
          items: currentOrganizer ? [currentOrganizer] : undefined,
          label: copy.nav.youngOrganizers,
        },
      ],
    },
  ];
}

export function buildSettingsNavGroups(copy: LayoutCopy): ShellNavGroup[] {
  return [
    {
      id: "settings",
      icon: SettingsIcon,
      label: copy.nav.settings,
      links: [
        {
          href: "/account/settings/profile",
          glyph: "profile",
          label: copy.nav.settingsSections.profile,
        },
        {
          href: "/account/settings/preferences",
          glyph: "preferences",
          label: copy.nav.settingsSections.preferences,
        },
        {
          href: "/account/settings/accounts",
          glyph: "accounts",
          label: copy.nav.settingsSections.accounts,
        },
        {
          href: "/account/settings/security",
          icon: ShieldCheckIcon,
          label: copy.nav.settingsSections.security,
        },
        {
          href: "/account/settings/authorizations",
          glyph: "key",
          label: copy.nav.settingsSections.authorizations,
        },
        {
          href: "/account/settings/danger",
          glyph: "danger",
          label: copy.nav.settingsSections.danger,
        },
      ],
    },
  ];
}

type NavigationUrl = Pick<URL, "origin" | "pathname" | "hash"> & {
  searchParams: Pick<URLSearchParams, "get">;
};

function queryLinkMatches(target: URL, current: NavigationUrl) {
  if (target.searchParams.size === 0) return false;
  if (current.pathname !== target.pathname) return false;
  for (const [key, value] of target.searchParams) {
    const actual = current.searchParams.get(key);
    if (actual === value) continue;
    if (
      actual == null &&
      key === "tab" &&
      value === "comments" &&
      target.pathname === "/admin/moderation"
    ) {
      continue;
    }
    return false;
  }
  return true;
}

export function isShellLinkActive(link: ShellLink, current: NavigationUrl) {
  if (!link.href.startsWith("/")) return false;
  const target = new URL(link.href, current.origin);
  const pathname = current.pathname;

  if (link.detail)
    return (
      (pathname === target.pathname ||
        (link.detail.tab === "introduction" &&
          `${pathname}/introduction` === target.pathname)) &&
      activeDetailTab(link.detail.kind, current) === link.detail.tab
    );
  if (target.searchParams.size > 0) return queryLinkMatches(target, current);

  if (target.pathname === "/news") {
    return pathname === "/news" || pathname.startsWith("/news/");
  }
  if (target.pathname.startsWith("/workspace/")) {
    return pathname === target.pathname;
  }
  if (target.pathname === "/catalog/young-events") {
    return (
      pathname === "/catalog/young-events" ||
      pathname.startsWith("/catalog/young-events/") ||
      pathname === "/catalog/young-organizers" ||
      pathname.startsWith("/catalog/young-organizers/")
    );
  }
  if (target.pathname === "/catalog/bus")
    return pathname === target.pathname || pathname.startsWith("/catalog/bus/");
  if (
    target.pathname === "/catalog/young-events/calendar" ||
    target.pathname === "/catalog/young-organizers"
  ) {
    return (
      pathname === target.pathname || pathname.startsWith(`${target.pathname}/`)
    );
  }
  if (
    [
      "/catalog/courses",
      "/catalog/sections",
      "/catalog/teachers",
      "/catalog/rooms",
    ].includes(target.pathname)
  ) {
    return (
      pathname === target.pathname || pathname.startsWith(`${target.pathname}/`)
    );
  }
  if (target.pathname === "/account/settings/profile") {
    return (
      pathname === "/account/settings" ||
      pathname === "/account/settings/profile"
    );
  }
  if (target.pathname.startsWith("/account/settings/")) {
    return pathname === target.pathname;
  }
  if (target.pathname.startsWith("/admin/")) {
    return (
      pathname === target.pathname || pathname.startsWith(`${target.pathname}/`)
    );
  }
  return pathname === target.pathname;
}

/** The closest navigation owner stays highlighted on its local pages. */
export function isShellLinkAncestor(link: ShellLink, current: NavigationUrl) {
  if (!link.href.startsWith("/")) return false;
  const target = new URL(link.href, current.origin);
  return (
    !target.search &&
    !isShellLinkActive(link, current) &&
    current.pathname.startsWith(`${target.pathname}/`)
  );
}

/** Reselecting an active module is not a request to discard list filters.
 * Keep the plain href for opening the full directory in another tab. */
export function keepCurrentModule(
  event: MouseEvent & { currentTarget: HTMLAnchorElement },
) {
  const link = event.currentTarget;
  if (
    event.button === 0 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    link.pathname === window.location.pathname &&
    !link.search &&
    !link.hash
  ) {
    event.preventDefault();
  }
}
