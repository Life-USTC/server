import ChartNoAxesColumnIcon from "@lucide/svelte/icons/chart-no-axes-column";
import FileTextIcon from "@lucide/svelte/icons/file-text";
import MessagesSquareIcon from "@lucide/svelte/icons/messages-square";
import { modelIcons } from "#lib/model-icons.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";
import { catalogDetailTabs } from "@/features/catalog/lib/catalog-detail-tab";
import { isSectionDetailTab } from "@/features/section-detail/lib/section-detail-tab";
import { currentCatalogDetailItem } from "./shell-nav-helpers";
import type { ShellLink } from "./types";

function detailTabIds(kind: unknown) {
  return kind === "course" || kind === "teacher"
    ? catalogDetailTabs
    : ([] as const);
}

export type DetailTab = (typeof catalogDetailTabs)[number];

export function activeDetailTab(
  kind: unknown,
  url: { pathname: string },
): DetailTab {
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
          href: `${current.href}/${tab}${search}`,
          icon: {
            introduction: FileTextIcon,
            sections: modelIcons.section,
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
