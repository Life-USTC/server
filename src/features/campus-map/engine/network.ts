import type { MapState } from "./atlas-types";
import { feederPanel } from "./feeders";
import { english, t } from "./language";
import {
  lines,
  member,
  type RailScheduleRow,
  type RailStation,
  routes,
  stationEntries,
  stations,
  swatches,
} from "./network-data";
import { isHoliday, wd } from "./rules";
import {
  englishStationName,
  lineName,
  lineNumber,
  stationExit,
  stationName,
} from "./stations";
import { btn, clean, esc, icon, url } from "./ui";

export { TransitLayer } from "./transit-layer";

const tag = (l: string) =>
  '<b class="line-swatch" style="--line:' +
  swatches[l] +
  '">' +
  esc(lineName(l)) +
  "</b>";
const mark = (name: string, el: string) =>
  btn(
    "station",
    name,
    el,
    "station-result",
    t("查看" + name + "时刻", "Times for " + stationName(name)),
  );
const routeButton = (l: string) =>
  btn("line", l, tag(l), "line-select", t("查看" + l, "View " + lineName(l)));
const panelHeader = (title: string, back = "") =>
  '<div class="rail-title">' +
  (back
    ? btn(
        "line",
        back === "all" ? "" : back,
        icon("ChevronLeft", 17),
        "",
        t("返回线路", "Back to lines"),
      )
    : "") +
  "<strong>" +
  esc(title) +
  "</strong>" +
  btn(
    "leave-network",
    "",
    icon("X", 17),
    "",
    t("关闭地铁", "Close metro panel"),
  ) +
  "</div>";

const isCurrent = (mode: string, date: string) => {
  const day = wd(date),
    rest = day === 0 || day === 6 || isHoliday(date);
  if (mode === "全日") return true;
  if (rest) return mode === "节假日";
  return (
    mode === "工作日" || (day === 5 ? mode === "周五" : mode.includes("周一"))
  );
};
const englishModes: Record<string, string> = {
  全日: "All days",
  周五: "Fridays",
  工作日: "Weekdays",
  "工作日(周一至周四)": "Mon–Thu",
  节假日: "Weekends and holidays",
};
const shortMode = (k: string) =>
  english
    ? englishModes[k] || k
    : k.replace("工作日(周一至周四)", "周一至周四");
const directionName = (direction: string) =>
  english
    ? "Towards " + stationName(direction.replace(/方向$/, ""))
    : direction;
function schedule(n: string, l: string, date: string, all = false) {
  const rows = Object.entries(stations[n].tables[l])
    .map(([dir, times]) => {
      const time = times.find(([mode]) => isCurrent(mode, date));
      const row = ([mode, a, b]: RailScheduleRow) =>
        '<div class="rail-times"><span>' +
        esc(all ? shortMode(mode) : directionName(dir)) +
        "</span><b>" +
        esc(a) +
        "</b><b>" +
        (b < a ? "<small>" + t("次日", "+1 day") + "</small>" : "") +
        esc(b) +
        "</b></div>";
      return all
        ? "<h4>" + esc(directionName(dir)) + "</h4>" + times.map(row).join("")
        : time
          ? row(time)
          : "";
    })
    .join("");
  return (
    '<section><div class="rail-times">' +
    routeButton(l) +
    "<span>" +
    t("首班", "First") +
    "</span><span>" +
    t("末班", "Last") +
    "</span></div>" +
    rows +
    "</section>"
  );
}
function entranceList(s: RailStation) {
  if (!s.exits) return "";
  const refs = s.exits
    .filter((e) => !e.closed)
    .map((e) => e.ref)
    .filter(Boolean)
    .sort();
  return (
    "<h4>" +
    t("出入口", "Entrances and exits") +
    (s.exits.every((e) => e.walk)
      ? ""
      : s.exits.some((e) => e.walk)
        ? t(" · 部分通道已标注", " · Some passages mapped")
        : "") +
    "</h4>" +
    [...new Set(refs)]
      .map((ref) =>
        btn(
          "rail-exit",
          ref,
          esc(ref),
          "exit-key",
          t("定位" + ref + "口", "Locate " + stationExit(ref)),
        ),
      )
      .join("")
  );
}
export function validNetwork(line: string, name: string) {
  return (
    (!line || Object.hasOwn(routes, line)) &&
    (!name || Object.hasOwn(stations, name)) &&
    (!line || !name || member(line, name))
  );
}
let searchNames: Record<string, string> | undefined;
export function networkResults(query: string) {
  const metroKeyword = /地铁|轨道交通|\bmetro\b/i;
  const raw = clean(
    query.replace(/^(合肥)?(轨道交通|地铁)|^(hefei\s+)?metro\b/i, ""),
  );
  const q = stationEntries.some(([n]) => clean(n) === raw)
    ? raw
    : raw.replace(/站$/, "");
  if (!q)
    return metroKeyword.test(query)
      ? '<section class="transport-hits">' +
          btn("network", "", t("合肥地铁", "Hefei Metro"), "station-result") +
          "</section>"
      : "";
  const match = lines.filter(
    (l) =>
      clean(l) === q ||
      clean(lineNumber(l)) === q ||
      clean("Line " + lineNumber(l)) === q,
  );
  searchNames ??= Object.fromEntries(
    stationEntries.map(([name]) => [name, clean(englishStationName(name))]),
  );
  const names = searchNames;
  const exact = (name: string) => clean(name) === q || names[name] === q;
  const hits = stationEntries
    .filter(
      ([n, s]) =>
        clean(n).includes(q) ||
        names[n].includes(q) ||
        (s.hub === "plane" && (q.includes("机场") || q.includes("AIRPORT"))) ||
        (s.hub === "train" &&
          ["火车", "高铁", "火车站", "高铁站", "TRAIN", "RAILWAY"].includes(q)),
    )
    .sort(([a], [b]) => Number(exact(b)) - Number(exact(a)))
    .slice(0, 6);
  if (!match.length && !hits.length) return "";
  return (
    '<section class="transport-hits"><h3>' +
    t("地铁", "Metro") +
    "</h3>" +
    match.map(routeButton).join("") +
    hits
      .map(([n, s]) =>
        mark(
          n,
          esc(stationName(n)) +
            "<small>" +
            Object.keys(s.tables)
              .map((line) => esc(lineName(line)))
              .join(" · ") +
            "</small>",
        ),
      )
      .join("") +
    "</section>"
  );
}
export function railPicker() {
  return (
    btn("line", "", t("全线", "All lines"), "rail-all") +
    lines.map((line) => btn("line", line, tag(line), "line-select")).join("")
  );
}
const hubGlyph = (s: RailStation) =>
  s.hub ? icon(s.hub === "plane" ? "Plane" : "TrainFront", 16) : "";
export function networkPanel(st: Pick<MapState, "line" | "station" | "date">) {
  const l = st.line,
    n = st.station;
  if (n) {
    const s = stations[n],
      list = Object.keys(s.tables).sort(
        (a, b) => Number(b === l) - Number(a === l),
      );

    return (
      panelHeader(stationName(n), l || "all") +
      '<div class="station-info">' +
      list.map((k) => schedule(n, k, st.date)).join("") +
      feederPanel(n) +
      entranceList(s) +
      "</div>"
    );
  }
  if (l)
    return (
      panelHeader(lineName(l), "all") +
      '<div class="rail-stops">' +
      routes[l].names
        .map((name, i) =>
          mark(
            name,
            "<span>" +
              String(i + 1).padStart(2, "0") +
              "</span>" +
              hubGlyph(stations[name]) +
              esc(stationName(name)) +
              icon("ChevronRight", 14),
          ),
        )
        .join("") +
      "</div>"
    );
  return (
    panelHeader(t("合肥地铁", "Hefei Metro")) +
    '<div class="rail-group">' +
    lines.map(routeButton).join("") +
    '</div><p class="transport-source">© ' +
    url(
      "https://www.openstreetmap.org/copyright",
      t("OpenStreetMap 贡献者", "OpenStreetMap contributors"),
    ) +
    " · " +
    url(
      "https://map.amap.com/subway/index.html?city=3401",
      t("高德地铁", "Amap Metro"),
    ) +
    " · " +
    url(
      "https://www.metroman.cn/cities/hefei/stations",
      t("地铁通", "MetroMan"),
    ) +
    "</p>"
  );
}
