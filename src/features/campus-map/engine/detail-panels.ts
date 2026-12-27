import type { MapFeature, RoomEntry } from "./atlas-types";
import type { BrowsePanels, SearchResults } from "./browse-panels";
import { type catalogue, inScope } from "./discover";
import { feederRoute, feederTitle } from "./feeders";
import { english, t } from "./language";
import { mapRelations } from "./map-relations";
import { networkPanel } from "./network";
import {
  countLabel,
  hint,
  links,
  placeName,
  quickRow,
  section,
} from "./panel-ui";
import {
  busStopName,
  campusForStop,
  type Ride,
  rideStop,
  routeLabel,
  stopOptions,
} from "./rules";
import type { shuttlePanel } from "./shuttlePanel";
import {
  areaOrder,
  btn,
  campusFull,
  catName,
  esc,
  icon,
  shortName,
} from "./ui";
import policy from "./venue-data";
import {
  createVenuePanels,
  slimHead,
  type VenuePanelOptions,
} from "./venue-panels";

export type { RelationSearchResult } from "./map-relations";
export { outdoors } from "./venue-panels";

type ShuttleControls = ReturnType<typeof shuttlePanel>;

interface DetailPanelOptions extends VenuePanelOptions {
  entries: readonly RoomEntry[];
  directory: Pick<ReturnType<typeof catalogue>, "catalog" | "groups">;
  mealPanel: (areas: ReturnType<typeof inScope>) => string;
  browse: () => Pick<
    BrowsePanels,
    "alternate" | "explore" | "featureRow" | "results" | "stationRow"
  >;
  departuresAt: ShuttleControls["departuresAt"];
  stopName: ShuttleControls["stopName"];
  panoramic: () => boolean;
  timetableFeedback: () => string;
  source: (id: string | number, title?: string, kind?: string) => string;
}

export function createDetailPanels(options: DetailPanelOptions) {
  const {
    st,
    db,
    facets,
    entries,
    records,
    directory,
    mealPanel,
    browse,
    departuresAt,
    stopName,
    panoramic,
    recordsAction,
    timetableFeedback,
    source,
  } = options;
  const { rooms: R, transit: B, sources: S } = db;
  const relations = mapRelations(st, records, facets);
  const { openRelation, orgSpaces, relationResults, relationSearch } =
    relations;
  const {
    classCard,
    openVenue,
    placeTime,
    refreshAgendas,
    showClassCard,
    venueMarker,
  } = createVenuePanels(options, relations);
  const areaGuide: Readonly<Partial<Record<string, string>>> = english
    ? {
        east: "Teaching Buildings 1, 2, and 5 · Main Auditorium",
        west: "Teaching Building 3 · Library · Synchrotron",
        middle: "Arts Education Center · Sports Hall",
        north: "Fusion Building · Plasma Physics Building",
        south: "Library and gym locations unconfirmed",
        high: "Library and Education Center · Student and Staff Activity Center · Yonghuai Lake",
        taihu: "Chemistry and Materials Building · Sports Field · Dining Hall",
      }
    : policy.campusSummaries;
  function overviewPanel() {
    if (st.filter !== "all") return directory.catalog();
    const keys = inScope(st.scope);
    const title = t("校区总览 · ", "Campus overview · ") + keys.length;
    const list = keys
      .map((k) =>
        btn(
          "campus",
          k,
          '<span class="campus-glyph">' +
            icon("University", 18) +
            '</span><span class="grow"><strong>' +
            campusFull[k] +
            "</strong><small>" +
            esc(areaGuide[k]) +
            "</small></span>" +
            icon("ChevronRight", 16),
          "result region-link",
        ),
      )
      .join("");
    const quick = [
      ["filter", "class", t("教室", "Classrooms"), "GraduationCap"],
      ["filter", "library", t("图书馆", "Libraries"), "BookOpen"],
      ["tab", "bus", t("校车", "Shuttles"), "BusFront"],
      ["filter", "food", t("餐饮", "Food and drink"), "Utensils"],
      ["filter", "sport", t("运动", "Sports"), "Dumbbell"],
      ["filter", "gate", t("校门", "Campus gates"), "DoorOpen"],
      ["filter", "landmark", t("景观", "Landmarks"), "TreePine"],
      ["filter", "culture", t("展馆", "Museums and galleries"), "Landmark"],
    ];
    return (
      '<div class="explore-title"><h2>' +
      title +
      "</h2>" +
      btn(
        "map",
        "fit",
        icon("Scan", 15) + t("重置视角", "Reset view"),
        "inline-action",
      ) +
      "</div>" +
      '<div class="quick">' +
      quick
        .map(([a, k, name, ic]) =>
          btn(a, k, `${icon(ic, 19)}<span>${name}</span>`, "quick-entry"),
        )
        .join("") +
      "</div>" +
      '<div id="front-news">' +
      "</div>" +
      section(
        t("选择校区", "Choose a campus"),
        list,
        btn(
          "range",
          st.scope === "all" ? "core" : "all",
          icon("Locate", 14) +
            (st.scope === "all"
              ? t("查看相邻四区", "View four neighboring campuses")
              : t("回到全景", "Return to overview")),
          "inline-action",
        ),
      ) +
      section(
        t("校外班车目的地", "Off-campus shuttle destinations"),
        stopOptions
          .filter((k) => !areaOrder.includes(campusForStop[k]))
          .map((id) => browse().stationRow(id))
          .join(""),
      ) +
      links([source("campuses"), source("plan")])
    );
  }
  // Keep the first view about the current selection. Long lists and original
  // floor plans stay interactive in the same map, behind one deliberate action.
  const chipAction = (
    a: string,
    v: string,
    ic: string,
    t: string,
    primary = false,
  ) =>
    btn(
      a,
      v,
      icon(ic, 15) + esc(t),
      `slim-action${primary ? " emphasis" : ""}`,
    );

  const smallNote = (text: string, flag = false) =>
    '<p class="slim-note' +
    (flag ? " warn" : "") +
    '">' +
    icon(flag ? "TriangleAlert" : "Info", 14) +
    esc(text) +
    "</p>";
  function letterModal(id: string | number) {
    const target = S[id]?.[2] || S[id]?.[1];
    if (target) location.assign(target);
  }

  function buildingList() {
    const allSites = inScope(st.scope);
    const groups = allSites
      .map((campus) => ({
        campus,
        buildings: Object.keys(R)
          .map((fid) => facets.get(fid))
          .filter((f): f is MapFeature => f?.campus === campus)
          .sort((a, b) => a.name.localeCompare(b.name, "zh")),
      }))
      .filter(({ buildings }) => buildings.length);
    const chosen = st.scope === "all";
    const reset = chosen
      ? ""
      : btn("all-classes", "", t("全部校区", "All campuses"), "inline-action");
    const extra = [...new Set(policy.courseRooms.map((room) => room.fid))]
      .map((id) => facets.get(id))
      .filter((f): f is MapFeature => !!f && allSites.includes(f.campus));
    const courses = extra.length
      ? section(
          t("仅查课程", "Schedule only"),
          extra
            .map((feature) =>
              quickRow(
                "course-site",
                feature.id,
                "CalendarDays",
                placeName(feature),
                shortName[feature.campus],
              ),
            )
            .join(""),
        )
      : "";
    const rows = groups
      .map(({ campus, buildings }) =>
        section(
          campusFull[campus],
          buildings
            .map((f) =>
              quickRow(
                "place",
                f.id,
                "Building2",
                placeName(f),
                "",
                countLabel(
                  entries.filter((r) => r.fid === f.id).length,
                  " 间",
                  "classroom",
                ),
              ),
            )
            .join(""),
        ),
      )
      .join("");
    return (
      '<div class="slim-directory"><div class="slim-subhead"><strong>' +
      t("按教学楼找教室", "Find classrooms by building") +
      "</strong>" +
      reset +
      "</div>" +
      (rows ||
        (!courses
          ? hint(
              t(
                "该校区暂未收录楼层图。",
                "No floor plans are listed for this campus.",
              ),
            )
          : "")) +
      courses +
      "</div>"
    );
  }
  function stopPlan(r: Ride | null | undefined, rows: readonly Ride[]) {
    const title = r
      ? r.route.map((k) => busStopName(routeLabel(k, r.table))).join(" → ")
      : `${busStopName(stopName(st.from))} → ${busStopName(stopName(st.to))}`;
    const header = slimHead(title, "", "BusFront");
    const feedback = timetableFeedback();
    if (feedback) return header + feedback;
    const stop = r && st.stopIdx != null;
    const options = r && !stop ? departuresAt(rideStop(r, r.start)[1]) : [];
    const routes = options
      .filter((o) => o.line !== r?.route.join("-"))
      .map((o) =>
        btn(
          "scheduled-trip",
          o.key,
          esc(o.via),
          "route-choice",
          o.via,
          `data-from="${o.from}" data-to="${o.to}"`,
        ),
      )
      .join("");
    const times = r
      ? rows
          .filter((o) => o.route.join("-") === r.route.join("-"))
          .map((o) =>
            btn(
              "trip",
              o.key,
              esc(o.depart || o.times[0] + t(" 始发", " departure")),
              o.key === r.key ? "on" : "",
            ),
          )
          .join("")
      : "";
    const stations = r
      ? r.route
          .map((id, i) =>
            btn(
              "bus-location",
              i,
              "<b>" +
                esc(busStopName(routeLabel(id, r.table))) +
                "</b><span>" +
                esc(r.times[i] || "") +
                "</span>",
              `board-choice${i === r.start ? " boarding" : ""}`,
            ),
          )
          .join("")
      : "";
    return (
      header +
      (r
        ? '<div class="inside-list">' +
          stations +
          "</div><h4>" +
          t(
            `${esc(routeLabel(r.route[r.depart ? r.start : 0], r.table))}发车`,
            "Departures from " +
              esc(
                busStopName(
                  routeLabel(r.route[r.depart ? r.start : 0], r.table),
                ),
              ),
          ) +
          '</h4><div class="mini-rooms">' +
          times +
          "</div>"
        : smallNote(
            !B.dates[st.date]
              ? t("当前快照无此日期", "Date unavailable")
              : rows.length
                ? t("今日班次已结束", "All departures have passed")
                : t("当天无直达班车", "No direct shuttles on this date"),
          )) +
      (routes ? `<div class="board-routes">${routes}</div>` : "") +
      (stop
        ? chipAction(
            "trip-map",
            "",
            "ArrowLeft",
            t("返回线路", "Back to route"),
          )
        : "") +
      (!rows.length ? browse().alternate() : "")
    );
  }
  function compactPanel(
    f: MapFeature | undefined,
    r: Ride | null | undefined,
    rows: readonly Ride[],
    found: SearchResults | undefined,
  ) {
    if (st.tab === "feeder")
      return (
        slimHead(feederTitle(st.feeder), "", "BusFront", "leave-feeder") +
        feederRoute(st.feeder, st.boarding, facets)
      );
    if (st.tab === "network") return networkPanel(st);
    if (st.tab === "bus") return stopPlan(r, rows);
    if (st.query) return browse().results(st.query, found) + recordsAction();
    if (showClassCard(f)) return classCard(f);
    if (st.filter === "class") return buildingList();
    if (st.filter !== "all") {
      if (st.filter === "bus")
        return panoramic()
          ? timetableFeedback() + directory.catalog()
          : browse().explore();
      const g = directory.groups(),
        meals = st.filter === "food" ? mealPanel(inScope(st.scope)) : "";
      return (
        '<div class="slim-subhead"><b>' +
        esc(catName(st.filter)) +
        "</b>" +
        btn("reset-lens", "", t("清除筛选", "Clear filters"), "inline-action") +
        "</div>" +
        (g.length
          ? g
              .map((row) =>
                section(
                  campusFull[row.key],
                  row.places.map((f) => browse().featureRow(f)).join(""),
                ),
              )
              .join("")
          : meals
            ? ""
            : hint(
                t(
                  "此范围暂未收录该类地点。",
                  "No mapped places of this kind in this area.",
                ),
              )) +
        meals
      );
    }
    return "";
  }

  return {
    compactPanel,
    letterModal,
    openRelation,
    openVenue,
    orgSpaces,
    overviewPanel,
    placeTime,
    refreshAgendas,
    relationResults,
    relationSearch,
    showClassCard,
    venueMarker,
  };
}
