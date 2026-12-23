import { availability } from "./rules.js";
import services from "./services.json";
import {
  areaOrder,
  btn,
  campusFull,
  catIcon,
  catName,
  clean,
  esc,
  icon,
  labelOf,
  matchesCategory,
  placeGlyph,
  shortName,
} from "./ui.js";

const { groups } = services;
export const inScope = (scope) =>
  scope === "all" ? areaOrder : groups[scope] || [scope];
export { roomKey } from "./room-code.js";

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
  facets,
  db,
  view,
  feed,
  mealPanel,
}) {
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
  function matches(f, category) {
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
  function describeStatus(f, count) {
    if (st.filter === "class")
      return (
        Object.keys(R[f.id].floors).length +
        " 个已标注楼层 · " +
        count +
        " 间教室"
      );
    const rows = availability(f, st.date, st.time);
    if (f.cat === "food" && rows.length > 1)
      return rows.length + " 项供餐安排 · 分开查看";
    const row = rows.find((r) => r.periods?.length);
    return row ? row.periods.map((p) => p.join("–")).join("、") : "";
  }
  function catalog() {
    const list = groups(),
      tab = st.filter;
    const total = list.reduce(
      (n, g) => n + (tab === "class" ? g.roomN : g.places.length),
      0,
    );
    const title =
      tab === "class" ? "找教室" : tab === "library" ? "图书馆" : catName(tab);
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
        ? "输入教室编号，也可以先选楼再看教室。"
        : tab === "gate"
          ? "只列有名称的校门与通道。位置和进出条件请以现场为准。"
          : tab === "library"
            ? "各馆阅览、借还和考试周的安排可能不同，点开查看服务时间。"
            : "按校区列出已有标注。开放安排请查看地点详情。";
    const content = list
      .map(({ key, places, roomN }) =>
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
            icon("Scan", 14) + "看地图",
            "inline-action",
            "只看" + campusFull[key],
          ),
        ),
      )
      .join("");
    return (
      '<div class="crumb">' +
      btn("filter", "all", icon("ChevronLeft", 14) + "全部地点", "back-btn") +
      btn(
        "share",
        "",
        icon("SquareArrowOutUpRight", 14) + "分享筛选",
        "inline-action",
      ) +
      "</div>" +
      '<div class="explore-title"><h2>' +
      title +
      "</h2>" +
      badge(
        list.length + " 个校区 · " + total + (tab === "class" ? " 间" : " 处"),
      ) +
      "</div>" +
      '<div class="choices catalog-tabs">' +
      nav +
      "</div>" +
      (tab === "food" ? mealPanel(inScope(st.scope)) : hint(caption)) +
      (content ||
        empty("此范围暂无已核实标注", "可切换到七区全景或尝试其他类别。"))
    );
  }
  return { catalog, groups };
}
