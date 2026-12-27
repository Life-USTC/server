import services from "../data/services.json";
import type { MapData, MapFeature, MapState, RoomEntry } from "./atlas-types";
import { t } from "./language";
import { availability } from "./rules";
import {
  areaOrder,
  btn,
  campusFull,
  catIcon,
  catName,
  icon,
  matchesCategory,
} from "./ui";

const campusGroups: Partial<Record<string, string[]>> = services.groups;
export const inScope = (scope: string) =>
  scope === "all" ? areaOrder : campusGroups[scope] || [scope];
export { roomKey } from "./room-code";

const directoryTabs = [
  "class",
  "library",
  "food",
  "sport",
  "culture",
  "landmark",
  "gate",
  "clinic",
  "service",
  "shop",
  "home",
];

interface CatalogueOptions {
  all: readonly MapFeature[];
  entries: readonly RoomEntry[];
  R: MapData["rooms"];
  st: Pick<MapState, "scope" | "filter" | "date" | "time">;
  featureRow(feature: MapFeature, details?: string): string;
  priority(feature: MapFeature): number;
  section(title: string, body: string, extra: string): string;
  empty(title: string, description: string): string;
  hint(message: string): string;
  badge(message: string): string;
  mealPanel(campusIds: string[]): string;
}

export function catalogue({
  all,
  entries,
  R,
  st,
  featureRow,
  priority,
  section,
  empty,
  hint,
  badge,
  mealPanel,
}: CatalogueOptions) {
  function groups() {
    return inScope(st.scope)
      .map((key) => {
        const places = all
          .filter((f) => f.campus === key && matches(f, st.filter))
          .sort((a, b) => priority(b) - priority(a));
        return {
          key,
          places,
          roomN: entries.filter((e) => e.campus === key).length,
        };
      })
      .filter((g) => g.places.length);
  }
  function matches(f: MapFeature, category: MapState["filter"]) {
    if (
      f.archived ||
      f.hidden ||
      f.kind === "candidate" ||
      (f.anonymous && !f.match)
    )
      return false;
    if (category === "class") return !!R[f.id];
    if (category === "bus") return f.kind === "stop";
    if (category === "gate")
      return (
        f.cat === "gate" &&
        f.kind !== "door" &&
        !f.limit &&
        !f.name.includes("未命名")
      );
    return matchesCategory(f, category);
  }
  function describeStatus(f: MapFeature, count: number) {
    if (st.filter === "class") {
      const floors = Object.keys(R[f.id].floors).length;
      return t(
        floors + " 个已标注楼层 · " + count + " 间教室",
        floors +
          (floors === 1 ? " mapped floor" : " mapped floors") +
          " · " +
          count +
          (count === 1 ? " classroom" : " classrooms"),
      );
    }
    const rows = availability(f, st.date, st.time);
    if (f.cat === "food" && rows.length > 1)
      return t(
        rows.length + " 项供餐安排 · 分开查看",
        rows.length + " meal schedules",
      );
    const periods = rows.find((r) => r.periods?.length)?.periods;
    return periods?.map((p) => p.join("–")).join(t("、", ", ")) ?? "";
  }
  function catalog() {
    const list = groups(),
      tab = st.filter;
    const total = list.reduce(
      (n, g) => n + (tab === "class" ? g.roomN : g.places.length),
      0,
    );
    const title =
      tab === "class" ? t("找教室", "Find a Classroom") : catName(tab);
    const nav = directoryTabs
      .map((k) =>
        btn(
          "filter",
          k,
          icon(catIcon(k), 14) + catName(k),
          "chip" + (k === tab ? " on" : ""),
          "",
          'aria-pressed="' + (k === tab) + '"',
        ),
      )
      .join("");
    const caption =
      tab === "class"
        ? t(
            "输入教室编号，也可以先选楼再看教室。",
            "Enter a room number or choose a building to see its classrooms.",
          )
        : tab === "gate"
          ? t(
              "只列有名称的校门与通道。位置和进出条件请以现场为准。",
              "Named campus gates and entrances. Check access at the gate.",
            )
          : tab === "library"
            ? t(
                "各馆阅览、借还和考试周的安排可能不同，点开查看服务时间。",
                "Choose a library to see study and circulation hours, including exam-week changes.",
              )
            : t(
                "按校区列出已有标注。开放安排请查看地点详情。",
                "Browse mapped places by campus. Select a place to see its hours.",
              );
    const content = list
      .map(({ key, places }) =>
        section(
          campusFull[key],
          places
            .map((f) =>
              featureRow(
                f,
                describeStatus(f, entries.filter((r) => r.fid === f.id).length),
              ),
            )
            .join(""),
          btn(
            "narrow",
            key,
            icon("Scan", 14) + t("看地图", "View Map"),
            "inline-action",
            t("只看" + campusFull[key], "View " + campusFull[key]),
          ),
        ),
      )
      .join("");
    return (
      '<div class="crumb">' +
      btn(
        "filter",
        "all",
        icon("ChevronLeft", 14) + t("全部地点", "All Places"),
        "back-btn",
      ) +
      btn(
        "share",
        "",
        icon("SquareArrowOutUpRight", 14) + t("分享筛选", "Share Filter"),
        "inline-action",
      ) +
      "</div>" +
      '<div class="explore-title"><h2>' +
      title +
      "</h2>" +
      badge(
        t(
          list.length +
            " 个校区 · " +
            total +
            (tab === "class" ? " 间" : " 处"),
          list.length +
            (list.length === 1 ? " campus" : " campuses") +
            " · " +
            total +
            (tab === "class"
              ? total === 1
                ? " classroom"
                : " classrooms"
              : total === 1
                ? " place"
                : " places"),
        ),
      ) +
      "</div>" +
      '<div class="choices catalog-tabs">' +
      nav +
      "</div>" +
      (tab === "food" ? mealPanel(inScope(st.scope)) : hint(caption)) +
      (content ||
        empty(
          t("此范围暂无已核实标注", "No verified places in this area"),
          t(
            "可切换到七区全景或尝试其他类别。",
            "Show all campuses or try a different category.",
          ),
        ))
    );
  }
  return { catalog, groups };
}

export type MapCatalogue = ReturnType<typeof catalogue>;
