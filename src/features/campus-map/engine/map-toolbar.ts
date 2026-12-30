import type { MapState } from "./atlas-types";
import { setContent } from "./content";
import { t } from "./language";
import { railPicker } from "./network";
import {
  $,
  areaOrder,
  btn,
  campusFull,
  catIcon,
  catName,
  icon,
  shortName,
} from "./ui";

const filters = [
  "all",
  "class",
  "library",
  "food",
  "gate",
  "sport",
  "clinic",
  "service",
  "shop",
  "culture",
  "home",
  "bus",
  "building",
  "road",
  "landmark",
];

export function updateFold(folded: boolean) {
  const panel = $("#fold-panel");
  if (panel.ariaExpanded === String(!folded)) return;
  const label = folded
    ? t("展开地图面板", "Expand map panel")
    : t("收起地图面板", "Collapse map panel");
  panel.setAttribute("aria-label", label);
  panel.title = label;
  panel.ariaExpanded = String(!folded);
  setContent(panel, icon(folded ? "ChevronDown" : "ChevronUp", 16));
}

// Keep the controls mounted through search, record fetches and floor changes.
// Replacing the menus here used to discard keyboard focus on every keystroke.
function mountButtons(container: HTMLElement, html: string) {
  setContent(container, html);
  return Array.from(
    container.querySelectorAll<HTMLButtonElement>("button[data-v]"),
  );
}

export function createToolbar(st: MapState) {
  const clock = $("#when");
  const filter = $("#place-filter");
  setContent(clock, icon("Clock3", 19));
  setContent($("#layer-tool"), icon("Layers", 19));
  setContent($("#venue-search"), icon("Search", 19));

  const campuses = mountButtons(
    $("#campuses"),
    btn(
      "range",
      "all",
      t("全校", "All campuses"),
      "campus",
      t("查看所有校区", "View all campuses"),
    ) +
      areaOrder
        .map((k) => btn("campus", k, shortName[k], "campus", campusFull[k]))
        .join(""),
  );
  const lines = mountButtons($("#rail-picker"), railPicker());
  const tabs = mountButtons(
    $("#tabs"),
    [
      ["class", t("教室", "Classrooms"), "GraduationCap"],
      ["bus", t("校车", "Shuttles"), "BusFront"],
      ["news", t("动态", "Updates"), "NotebookText"],
    ]
      .map(([key, label, glyph]) => btn("tab", key, icon(glyph, 16) + label))
      .join(""),
  );
  const choices = mountButtons(
    $("#filter-menu"),
    filters
      .map((k) => btn("map-filter", k, icon(catIcon(k), 16) + catName(k)))
      .join(""),
  );

  return function updateToolbar(lens: string, scope: string, board: boolean) {
    const time = st.date + " " + st.time;
    clock.title = time + t(" · 北京时间", " · China Standard Time");
    clock.setAttribute("aria-label", t("日期与时间 ", "Date and time ") + time);
    for (const item of campuses) {
      const key = item.dataset.v;
      item.dataset.do = board
        ? "board-area"
        : key === "all"
          ? "range"
          : "campus";
      item.classList.toggle("active", key === scope && st.tab !== "network");
      item.setAttribute("aria-pressed", String(key === scope));
    }
    for (const item of lines)
      item.classList.toggle(
        "active",
        st.tab === "network" && item.dataset.v === st.line,
      );
    for (const item of tabs)
      item.classList.toggle(
        "active",
        item.dataset.v === lens || item.dataset.v === st.tab,
      );
    filter.classList.toggle("on", st.filter !== "all");
    for (const item of choices)
      item.setAttribute("aria-pressed", String(item.dataset.v === st.filter));
  };
}
