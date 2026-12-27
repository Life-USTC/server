import type { MapData, MapFeature, MapState, RoomEntry } from "./atlas-types";
import {
  aedQuery,
  createBrowseSearch,
  type DatedBoarding,
  type SearchResults,
} from "./browse-search";
import type { RelationSearchResult } from "./detail-panels";
import { t } from "./language";
import type { Viewer } from "./map";
import type { menus } from "./meal-view";
import { mealServices } from "./meals";
import { displayName } from "./names";
import { networkResults } from "./network";
import {
  badge,
  countLabel,
  floorLabel,
  links,
  note,
  placeName,
  section,
} from "./panel-ui";
import { priority } from "./place-search";
import {
  type BoardingReference,
  boardingReferences,
  busStopDetail,
  busStopName,
  campusForStop,
  nextTrip,
  rideOptions,
  rideStop,
  stopOptions,
  type visibleNotices,
} from "./rules";
import type { StoryFeed } from "./stories";
import {
  areaOrder,
  btn,
  campusFull,
  catIcon,
  catName,
  esc,
  icon,
  labelOf,
  matchesCategory,
  placeGlyph,
  placeTitle,
  shortName,
} from "./ui";
import policy from "./venue-data";

export type { SearchResults } from "./browse-search";

type BrowseOptions = {
  db: MapData;
  st: MapState;
  all: readonly MapFeature[];
  entries: readonly RoomEntry[];
  byRoom: ReadonlyMap<string, RoomEntry>;
  facets: ReadonlyMap<string, MapFeature>;
  view: Pick<Viewer, "world" | "v">;
  feed: StoryFeed;
  mealPanel: ReturnType<typeof menus>;
  relationSearch: (query: string) => RelationSearchResult;
  relationResults: (
    results: RelationSearchResult,
    eventsOnly?: boolean,
  ) => string;
  noticesOf: (id: string | null) => ReturnType<typeof visibleNotices>;
  openTransit: (from: number, to: number, rideKey?: string) => void;
  browseMeals: () => void;
  chooseRoom: (room: string) => void;
  pick: (fid: string) => void;
  render: (action: "keep", keepScroll: boolean) => void;
  source: (id: string | number, title?: string, kind?: string) => string;
  dateBadge: () => string;
  timetableFeedback: () => string;
};

export function empty(title: string, description: string) {
  return (
    '<div class="empty">' +
    icon("SearchX", 26) +
    "<b>" +
    esc(title) +
    "</b><p>" +
    esc(description) +
    "</p></div>"
  );
}

export function createBrowsePanels({
  db,
  st,
  all,
  entries,
  byRoom,
  facets,
  view,
  feed,
  mealPanel,
  relationSearch,
  relationResults,
  noticesOf,
  openTransit,
  browseMeals,
  chooseRoom,
  pick,
  render,
  source,
  dateBadge,
  timetableFeedback,
}: BrowseOptions) {
  const { campuses: C, rooms: R, transit: B } = db;
  const { searchResults, nearbyAED, rememberAEDOrigin, stopName } =
    createBrowseSearch({
      bus: B,
      st,
      all,
      entries,
      byRoom,
      facets,
      view,
      feed,
      relationSearch,
    });

  function describePlace(f: MapFeature) {
    if (f.publicStop) return t("公交站", "Bus stop");
    if (f.restaurants)
      return countLabel(f.restaurants.length, " 个餐厅", "restaurant");
    if (f.archived)
      return t("历史资料 · 位置待核", "Archive record · Location unconfirmed");
    if (f.kind === "counter") return displayName(f.location);
    if (f.referenceOnly)
      return t(
        "开放地图编号 · 用途待核实",
        "Open map feature · Use unconfirmed",
      );
    if (f.kind === "road") return t("校园道路", "Campus road");
    if (f.kind === "candidate")
      return t("影像候选 · 待核实", "Estimated from imagery · Unverified");
    if (f.kind === "passage")
      return f.gateReported
        ? t("门区方位 · 位置待复核", "Gate area · Location unconfirmed")
        : t("道路交界 · 待核实", "Road junction · Unverified");
    if (f.kind === "door")
      return f.limit
        ? t("存在通行限制", "Access restrictions apply")
        : t("建筑出入口标记", "Building entrance marker");
    if (f.kind === "gate")
      return f.limit
        ? t("存在通行限制", "Access restrictions apply")
        : t("门点 · 未核实通行条件", "Gate marker · Access unconfirmed");
    if (f.kind === "stop") return t("校车乘车点", "Campus shuttle stop");
    if (f.kind === "zone" || policy.unlocated[f.id])
      return t("片区定位", "Approximate area");
    if (R[f.id])
      return countLabel(
        entries.filter((r) => r.fid === f.id).length,
        " 间已标注教室",
        "mapped classroom",
      );
    return f.match === "reference"
      ? t("名称待复核", "Name unconfirmed")
      : catName(f.cat);
  }
  function featureRow(f: MapFeature, extra = "") {
    const count = feed.tagged(f).length;
    const old = db.directory?.[f.id]?.former;
    const sub =
      extra ||
      (f.external
        ? displayName(f.location)
        : old
          ? t("原 " + old, "Formerly " + displayName(old))
          : [
              shortName[f.campus],
              describePlace(f),
              count ? countLabel(count, " 篇动态", "update") : "",
            ]
              .filter(Boolean)
              .join(" · "));
    return btn(
      "place",
      f.id,
      placeGlyph(f.cat) +
        '<span class="grow"><strong>' +
        esc(placeName(f)) +
        "</strong><small>" +
        esc(sub) +
        "</small></span>" +
        icon("ChevronRight", 15),
      "result",
      t("查看" + f.name, "View " + placeTitle(f)),
    );
  }
  function roomRow(e: RoomEntry) {
    const building = facets.get(e.fid);
    return btn(
      "room",
      e.code,
      placeGlyph("class") +
        '<span class="grow"><strong>' +
        esc(e.code) +
        "</strong><small>" +
        shortName[e.campus] +
        " · " +
        esc(building ? labelOf(building) : e.fid) +
        " · " +
        floorLabel(e.floor) +
        (e.scheduleOnly ? t(" · 仅课表", " · Schedule only") : "") +
        "</small></span>" +
        icon("ChevronRight", 15),
      "result",
      t("查看教室 ", "Open classroom ") + e.code,
    );
  }
  function stopDirectory(board: DatedBoarding) {
    const { scope, groups, selected, refs, pins } = board;
    const select = (k: string, title: string) =>
      btn(
        "board-area",
        k,
        title,
        "chip" + (scope === k ? " on" : ""),
        "",
        'aria-pressed="' + (scope === k) + '"',
      );
    const list = groups.map(({ k }) => k);
    if (scope !== "all" && !list.includes(scope)) list.push(scope);
    const header =
      '<div class="explore-title"><h2>' +
      t("当日乘车点", "Boarding stops for this date") +
      "</h2>" +
      dateBadge() +
      "</div>" +
      '<div class="article-scopes">' +
      select("all", t("全部", "All")) +
      list.map((k) => select(k, shortName[k])).join("") +
      "</div>";
    const feedback = timetableFeedback();
    if (feedback) return header + feedback;
    if (!B.dates[st.date]) {
      const dates = Object.keys(B.dates).sort();
      return (
        header +
        empty(
          t("当前快照无此日期", "Date unavailable"),
          dates.length
            ? t(
                `校车日期覆盖 ${dates[0]} 至 ${dates.at(-1)}。请更改日期或查看平台时刻表。`,
                `The shuttle schedule covers ${dates[0]} to ${dates.at(-1)}. Choose another date or check the university timetable.`,
              )
            : t(
                "当前快照没有已公布的日期。",
                "This timetable has no published dates.",
              ),
        )
      );
    }
    if (!refs.length)
      return (
        header +
        empty(
          t(
            "当天时刻表未列该校区",
            "No listed stops at this campus on this date",
          ),
          t(
            "可切换日期，或查看全部校区。",
            "Choose another date or view all campuses.",
          ),
        )
      );
    const text = pins.length
      ? t(
          `已标出 ${pins.length} 处位置参考。校门和楼栋只供辨认方位，乘车前请核对班次与站牌。`,
          `The map shows ${countLabel(pins.length, "", "approximate stop")}. Use gates and buildings for orientation and confirm the trip and stop signs before boarding.`,
        )
      : t(
          "只有文字说明，未标注具体上车位置。",
          "Only a text description is available for this boarding stop.",
        );
    return (
      header +
      note(text, "BusFront", "soft") +
      selected
        .map(({ k, refs }) =>
          section(
            campusFull[k],
            refs.map((x) => boardingRow(x)).join(""),
            scope === "all" && refs.some((r) => r.fid)
              ? btn(
                  "board-area",
                  k,
                  icon("Scan", 14) + t("放大", "Zoom in"),
                  "inline-action",
                )
              : "",
          ),
        )
        .join("")
    );
  }
  function showAED() {
    st.aed = !st.aed;
    render("keep", true);
  }
  function results(
    q: string,
    {
      rel,
      matches,
      places,
      stations,
      stories,
      menus,
      ambiguous,
      pins,
      board,
      siteName,
    }: SearchResults = searchResults(q),
  ) {
    if (board) return stopDirectory(board);
    if (aedQuery.test(q)) {
      const rows = nearbyAED(places).map(({ f, meters }) =>
        featureRow(
          f,
          shortName[f.campus] +
            (meters < 1
              ? t(" · 本楼 · ", " · This building · ")
              : t(" · 约 ", " · About ") +
                Math.round(meters) +
                t(" 米 · ", " m · ")) +
            (displayName(policy.aed[f.id]) || "AED"),
        ),
      );
      return section(
        t("全部 AED · ", "All AEDs · ") +
          countLabel(rows.length, " 处场所", "location"),
        rows.join(""),
      );
    }
    if (
      /aed|除颤器|急救设备/i.test(q) &&
      places.some((f) => f.id in policy.aed)
    ) {
      const list = places
        .filter((f) => f.id in policy.aed)
        .sort(
          (a, b) =>
            Number(b.campus === st.campus) - Number(a.campus === st.campus) ||
            a.campus.localeCompare(b.campus),
        );
      return section(
        "AED · " + countLabel(list.length, " 处场所", "location"),
        list
          .map((f) =>
            featureRow(
              f,
              shortName[f.campus] +
                " · " +
                (displayName(policy.aed[f.id]) || "AED"),
            ),
          )
          .join(""),
      );
    }
    const transport = networkResults(q);
    const count =
      rel.org.length +
      rel.events.length +
      matches.length +
      places.length +
      stations.length +
      stories.length +
      menus.length;
    const title =
      '<div class="result-title"><b>' +
      t("全部校区", "All campuses") +
      "</b><span>" +
      countLabel(count, " 项匹配", "match", "matches") +
      "</span></div>";
    if (!count)
      return (
        transport ||
        title +
          empty(
            t("暂时没有匹配", "No matches found"),
            t(
              "可以试试完整教室编号、楼名、机构或校门名称。",
              "Try a full classroom code, building, organization, or campus gate name.",
            ),
          ) +
          links([
            source("school", t("学校校园地图", "University campus map")),
            source("catalog", t("教务处楼层图", "Registrar's floor plans")),
          ])
      );
    return (
      transport +
      title +
      (ambiguous
        ? note(
            siteName
              ? t(
                  `其他楼里也有这个室号。${esc(siteName)}仅定位到楼栋，请确认完整楼名。`,
                  `That room number appears in more than one building. ${esc(displayName(siteName))} locates the building only. Check its full name.`,
                )
              : t(
                  "这个简称对应多个校区，请在地图或列表中选择教室。",
                  "That short code matches several campuses. Choose a room on the map or in the list.",
                ),
            "Info",
            "soft",
          )
        : siteName
          ? note(
              t(
                `已找到${esc(siteName)}，目前只定位到楼栋。`,
                `Found ${esc(displayName(siteName))}. Only the building is mapped.`,
              ),
              "MapPin",
              "soft",
            )
          : pins.length && !rel.pins.length
            ? note(
                t(
                  `地图上已标出 ${pins.length} 处同类地点，点击名称查看详情。`,
                  `The map shows ${countLabel(pins.length, "", "related place")}. Select a name for details.`,
                ),
                "MapPin",
                "soft",
              )
            : "") +
      (matches.length
        ? section(
            t("教室 · ", "Classrooms · ") + matches.length,
            matches.map(roomRow).join(""),
          )
        : "") +
      (places.length
        ? section(
            t("地点 · ", "Places · ") + places.length,
            places.map((f) => featureRow(f)).join(""),
          )
        : "") +
      relationResults(rel) +
      (menus.length ? mealPanel(areaOrder, menus) : "") +
      (stations.length
        ? section(
            t("校车目的地", "Shuttle destinations"),
            stations.map((id) => stationRow(+id)).join(""),
          )
        : "") +
      relationResults(rel, true) +
      (stories.length
        ? section(
            t("相关动态 · ", "Related updates · ") + stories.length,
            stories.map((a) => feed.storySummary(a)).join(""),
          )
        : "")
    );
  }
  function stationRow(id: string | number) {
    const n = stopName(id);
    return btn(
      "bus-at",
      id,
      placeGlyph("bus") +
        '<span class="grow"><strong>' +
        esc(n) +
        "</strong><small>" +
        t("按日期、方向查看班车", "Find shuttles by date and direction") +
        "</small></span>" +
        icon("ChevronRight", 15),
      "result",
    );
  }
  const atCampus = () => boardingReferences(B, st.date, st.campus);
  function boardingRow(x: BoardingReference) {
    const start = x.out[0];
    const [a, b] = start ? [x.id, start] : [x.in[0], x.id];
    const show = x.fid
      ? btn(
          "place",
          x.fid,
          icon("MapPin", 14) + t("位置参考", "Approximate location"),
          "inline-action",
        )
      : "";
    const matching = rideOptions(B, st.date, a, b).filter(
      (r) => rideStop(r, r.route.indexOf(x.id))[0] === x.label,
    );
    const chosen = nextTrip(matching, st.time) || matching.at(-1);
    const find = btn(
      "boarding",
      JSON.stringify([a, b, chosen?.key || ""]),
      icon("BusFront", 14) +
        (chosen?.depart && chosen.depart < st.time
          ? t("查看早前班次", "Earlier departures")
          : t("查班车", "Find shuttles")),
      "inline-action",
    );
    return (
      '<article class="notice-card"><div class="status-line"><strong>' +
      esc(busStopName(x.label)) +
      "</strong>" +
      badge(
        x.fid
          ? facets.get(x.fid)?.kind === "stop"
            ? t("校车站", "Shuttle stop")
            : t("位置参考", "Approximate location")
          : t("仅文字", "Text directions only"),
      ) +
      "</div><p>" +
      esc(busStopDetail(x.detail)) +
      '</p><div class="notice-actions">' +
      show +
      find +
      (x.source ? source(x.source, t("出处", "Source")) : "") +
      "</div></article>"
    );
  }
  function explore() {
    if (st.query) return results(st.query);
    const v = C[st.campus],
      fl = st.filter;
    const places = all
      .filter(
        (f) =>
          !f.archived &&
          f.campus === st.campus &&
          (fl === "all" || matchesCategory(f, fl)) &&
          (f.kind !== "candidate" || st.layers.candidates),
      )
      .sort((a, b) => priority(b) - priority(a));
    const codes = [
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
      ...(v.features.some((f) => f.kind === "road") ? ["road"] : []),
    ];
    if (v.features.some((f) => f.cat === "landmark")) codes.push("landmark");
    const choice = (
      fl === "all" ? codes : [fl, ...codes.filter((k) => k !== fl)]
    )
      .map((code) =>
        btn(
          "filter",
          code,
          icon(catIcon(code), 15) + catName(code),
          "chip" + (fl === code ? " on" : ""),
          "",
          'aria-pressed="' + (fl === code) + '"',
        ),
      )
      .join("");
    const rec = entries.filter((e) => e.campus === st.campus).length;
    const extra = fl === "bus" ? atCampus() : [];
    const help =
      fl !== "bus"
        ? ""
        : timetableFeedback() ||
          (!B.dates[st.date]
            ? note(
                t(
                  "当前日期尚未收录。请切换日期或查校方时刻表。",
                  "This date is unavailable. Choose another date or check the university timetable.",
                ),
                "BusFront",
              )
            : extra.length
              ? note(
                  t(
                    "按当日班次显示站台、建筑和门区。只知道校区或文字方位时保留文字说明。",
                    "Stops, buildings, and gate areas reflect the timetable for the selected date. Text directions are shown when precise locations are unavailable.",
                  ),
                  "BusFront",
                )
              : note(
                  t(
                    "当日已发布的班车表没有本站。",
                    "The published schedule has no departures from this stop on that date.",
                  ),
                  "BusFront",
                ));
    const nearby =
      fl === "bus"
        ? []
        : places.filter((f) => fl !== "all" || !f.anonymous || f.match);
    const other = fl === "bus" ? [] : places.filter((f) => !nearby.includes(f));
    return (
      '<div class="explore-title"><h2>' +
      esc(displayName(v.name)) +
      "</h2>" +
      btn(
        "range",
        "all",
        icon("Waypoints", 15) + t("校区总览", "Campus overview"),
        "inline-action",
      ) +
      "</div>" +
      '<p class="eyebrow stats">' +
      countLabel(v.buildings, " 个建筑轮廓", "building outline") +
      (rec
        ? " · " + countLabel(rec, " 间教室已标注", "mapped classroom")
        : t(" · 教室标注待补充", " · Classroom mapping pending")) +
      "</p>" +
      '<div class="choices' +
      (fl !== "all" ? " chosen-filter" : "") +
      '">' +
      choice +
      "</div>" +
      (fl === "food" ? mealPanel([st.campus]) : "") +
      (fl === "gate"
        ? note(
            t(
              "门点仅作方向参考。道路交点、建筑入口与可通行的校门分开标注。",
              "Gate markers are for orientation. Road junctions, building entrances, and confirmed campus gates are marked separately.",
            ),
            "DoorOpen",
          )
        : "") +
      help +
      (extra.length
        ? section(
            t("当日乘车点", "Boarding stops for this date"),
            extra.map((x) => boardingRow(x)).join(""),
            dateBadge(),
          )
        : "") +
      (nearby.length
        ? section(
            fl === "all" ? t("校内地点", "Campus places") : catName(fl),
            nearby.map((f) => featureRow(f)).join(""),
            '<span class="small-count">' +
              countLabel(nearby.length, " 项", "place") +
              "</span>",
          )
        : !extra.length &&
            fl !== "bus" &&
            !(fl === "food" && mealServices.some((s) => s.campus === st.campus))
          ? empty(
              t(
                "本校区暂无这类标注",
                "No mapped places of this kind at this campus",
              ),
              t(
                "只表示当前数据没有收录，建议查询校方校园地图。",
                "Check the official campus map for more locations.",
              ),
            ) +
            links([
              source("school", t("学校三维地图", "University 3D campus map")),
            ])
          : "") +
      (other.length
        ? "<details><summary>" +
          t("未命名建筑 · ", "Unnamed buildings · ") +
          other.length +
          "</summary>" +
          other
            .map((f) =>
              featureRow(f, t("开放地图 ", "Open map feature ") + f.id),
            )
            .join("") +
          "</details>"
        : "")
    );
  }

  function previewNotice(n: ReturnType<typeof visibleNotices>[number]) {
    if (!noticesOf(null).includes(n)) {
      st.date = n.date;
      st.time = n.time;
    }
    if (n.bus) {
      st.rideKey = "";
      openTransit(...n.bus);
      return;
    }
    if (n.source === 41 || n.source === 101) {
      browseMeals();
      return;
    }
    const room = n.room || "";
    if (room) chooseRoom(room);
    else pick(n.ids[0]);
  }
  function alternate() {
    const options = [];
    for (const from of stopOptions)
      for (const to of stopOptions) {
        if (
          campusForStop[from] !== campusForStop[st.from] ||
          campusForStop[to] !== campusForStop[st.to] ||
          (from === st.from && to === st.to)
        )
          continue;
        const rows = rideOptions(B, st.date, from, to);
        if (rows.length)
          options.push({ from, to, rows, next: nextTrip(rows, st.time) });
      }
    const choice = options.sort(
      (a, b) =>
        Number(!!b.next) - Number(!!a.next) || b.rows.length - a.rows.length,
    )[0];
    if (!choice) return "";
    const { from, to, rows, next } = choice;
    const name = stopName(from) + " → " + stopName(to);
    return btn(
      "alternative",
      from + "," + to,
      icon("BusFront", 16) +
        t("改查 ", "Try ") +
        esc(name) +
        " · " +
        countLabel(rows.length, " 班", "trip") +
        (next?.depart ? " · " + next.depart : ""),
      "slim-action alternate",
      t("更换乘车点 ", "Change boarding stop to ") + name,
    );
  }

  return {
    featureRow,
    searchResults,
    results,
    stationRow,
    explore,
    previewNotice,
    alternate,
    showAED,
    rememberAEDOrigin,
  };
}

export type BrowsePanels = ReturnType<typeof createBrowsePanels>;
