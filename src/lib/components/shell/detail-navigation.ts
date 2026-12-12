import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";
import ChartNoAxesColumnIcon from "@lucide/svelte/icons/chart-no-axes-column";
import ClipboardCheckIcon from "@lucide/svelte/icons/clipboard-check";
import FileTextIcon from "@lucide/svelte/icons/file-text";
import MessagesSquareIcon from "@lucide/svelte/icons/messages-square";
import PresentationIcon from "@lucide/svelte/icons/presentation";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import { catalogDetailTabs } from "@/features/catalog/lib/catalog-detail-tab";
import {
  isSectionDetailTab,
  sectionDetailNavigationTabs,
  sectionTableAnchor,
} from "@/features/section-detail/lib/section-detail-tab";
import { currentCatalogDetailItem } from "./shell-nav-helpers";
import type { ShellLink } from "./types";

export function detailTabIds(kind: unknown) {
  return kind === "section"
    ? sectionDetailNavigationTabs
    : kind === "course" || kind === "teacher"
      ? catalogDetailTabs
      : ([] as const);
}

export type DetailTab =
  | (typeof sectionDetailNavigationTabs)[number]
  | (typeof catalogDetailTabs)[number];

export function detailTabHref(
  kind: "course" | "section" | "teacher",
  root: string,
  tab: DetailTab,
  search = "",
) {
  if (kind === "section" && search) {
    const params = new URLSearchParams(search);
    if (params.has("homeworkId")) {
      params.delete("homeworkId");
    }
    params.delete("view");
    params.delete("homeworkView");
    search = params.size ? `?${params}` : "";
  }
  return kind === "section"
    ? `${root}${search}#${tab}`
    : `${root}/${tab}${search}`;
}

export function activeDetailTab(
  kind: unknown,
  url: {
    pathname: string;
    hash?: string;
    searchParams?: Pick<URLSearchParams, "get">;
  },
): DetailTab {
  if (kind === "section") {
    return (
      sectionTableAnchor(url.hash) ??
      (url.searchParams?.get("homeworkId")
        ? "homework"
        : url.searchParams?.get("view") === "table"
          ? "schedule"
          : "timeline")
    );
  }
  const segment = url.pathname.split("/")[4];
  return detailTabIds(kind).find((tab) => tab === segment) ?? "introduction";
}

export function legacyDetailDestination(
  kind: unknown,
  url:
    | URL
    | {
        pathname: string;
        hash: string;
        search: string;
        searchParams: Pick<URLSearchParams, "get">;
      },
) {
  const root = url.pathname.split("/").slice(0, 4).join("/");
  const fragment = url.hash.slice(1);
  if (kind === "section") {
    const segment = url.pathname.split("/")[4];
    if (!isSectionDetailTab(segment)) return null;
    const anchor = segment === "calendar" ? "schedule" : segment;
    return `${root}${url.search}${url.hash || `#${anchor}`}`;
  }
  const tab = fragment.startsWith("comment-")
    ? "comments"
    : detailTabIds(kind).find((id) => id === fragment);
  if (!tab || url.pathname === `${root}/${tab}`) return null;
  const anchor = fragment.startsWith("comment-") ? url.hash : "";
  return `${root}/${tab}${url.search}${anchor}`;
}

/** Public entity facts and route-declared content capabilities only. */
export function detailNavigation(
  pageData: Record<string, unknown>,
  pathname: string,
  copy: LayoutCopy,
  search = "",
) {
  const kind = pageData.shellDetail;
  if (kind !== "course" && kind !== "section" && kind !== "teacher")
    return null;
  const collection =
    kind === "course"
      ? "/catalog/courses"
      : kind === "section"
        ? "/catalog/sections"
        : "/catalog/teachers";
  const current = currentCatalogDetailItem(collection, pathname, pageData);
  if (!current) return null;
  const labels = copy.shell.detailNavigation;
  const tabs = detailTabIds(kind);
  return {
    collection: {
      href: collection,
      label:
        kind === "course"
          ? copy.nav.courses
          : kind === "section"
            ? copy.nav.sections
            : copy.nav.teachers,
    },
    current: {
      ...current,
      items: tabs.map(
        (tab): ShellLink => ({
          href: detailTabHref(kind, current.href, tab, search),
          icon: {
            introduction: FileTextIcon,
            exams: ClipboardCheckIcon,
            schedule: CalendarClockIcon,
            timeline: CalendarClockIcon,
            homework: ClipboardCheckIcon,
            sections: PresentationIcon,
            comments: MessagesSquareIcon,
            overview: ChartNoAxesColumnIcon,
          }[tab],
          label: labels[tab],
          detail: { tab, kind },
        }),
      ),
    },
  };
}
