import { tileFrame } from "@life-ustc/campus-map";
import { unzlibSync } from "fflate";
import { reportMapAction } from "../../../lib/metrics/map-action";
import mapDirectory from "../data/directory.json";
import { buildingFloors } from "../floors";
import { calendarGrid } from "./calendarGrid.js";
import { classroomLessons, classroomSchedules } from "./classroom.js";
import { setContent } from "./content.js";
import { catalogue, inScope } from "./discover.js";
import { feederLinks, feederRoute, feederTitle } from "./feeders.js";
import { floorControls } from "./floorControls.js";
import { english, t } from "./language.js";
import { mapLevel, planLevel, profileLevel } from "./levels.js";
import { Viewer } from "./map.js";
import { findMenus, menus } from "./meal-view.js";
import { mealServices } from "./meals.js";
import { displayName } from "./names.js";
import {
  networkPanel,
  networkResults,
  railPicker,
  TransitLayer,
  validNetwork,
} from "./network.js";
import { mapRoomChoice, matchPlaces, priority } from "./place-search.js";
import {
  applyDirectory,
  cleanDate,
  mapParameters,
  projectDate,
  readMapParams,
} from "./places.js";
import { platformEstimate } from "./platform.js";
import { bindPreview } from "./preview.js";
import { recordLoader, recordStore } from "./records.js";
import { roomAddress, roomKey } from "./room-code.js";
import {
  availability,
  boardingReferences,
  busStopDetail,
  busStopName,
  campusForStop,
  compactDate,
  examDay,
  exhibits,
  nextTrip,
  niceDate,
  notices,
  rideOptions,
  rideStop,
  routeLabel,
  stopByCampus,
  stopOptions,
  stops,
  upcomingShuttles,
  visibleNotices,
  weekText,
} from "./rules.js";
import schedule from "./services.js";
import { shuttlePanel } from "./shuttlePanel.js";
import { englishStationName } from "./stations.js";
import { stories } from "./stories.js";
import { fetchTimetable } from "./transit-loader.js";
import {
  $,
  $$,
  areaOrder,
  attr,
  btn,
  campusFull,
  campusNames,
  categories,
  catIcon,
  catName,
  clean,
  esc,
  iBtn,
  icon,
  labelOf,
  matchesCategory,
  osmUrl,
  placeGlyph,
  placeTitle,
  shortName,
  snapshot,
  url,
} from "./ui.js";
import policy from "./venue-data.js";
import { applyVenues, roomChoices, venueKind } from "./venue-model.js";

const placeName = (feature) => (english ? placeTitle(feature) : feature.name);
const joinNames = (names) => names.join(t("、", ", "));
const floorLabel = (floor) => t(floor + " 层", "Floor " + floor);
const countLabel = (count, zhUnit, enUnit, enPlural = enUnit + "s") =>
  count + t(zhUnit, " " + (count === 1 ? enUnit : enPlural));
const aedQuery =
  /^(?:附近\s*|nearby\s+)?(?:AED|除颤器|急救设备|defibrillators?|emergency equipment)$/i;

export function mountMap(db, history, signal, onRoomChange) {
  db.directory = structuredClone(mapDirectory);
  const listen = (node, name, handler) =>
    node.addEventListener(name, handler, { signal });
  const { lite } = db;
  const pendingFloors = new Set();
  const { campuses: C, rooms: R, transit: B, sources: S } = db;
  applyVenues(db);
  const base = location.origin;

  const bytes = lite
    ? null
    : async (id) => {
        const res = await fetch(`/atlas/models/${id}.bin`, { signal });
        if (!res.ok) throw new Error(id);
        return unzlibSync(new Uint8Array(await res.arrayBuffer()));
      };
  const { aliases, related: articleIndex, news } = applyDirectory(db);
  const records = recordStore(db, news, articleIndex);

  const all = areaOrder.flatMap((k) =>
    C[k].features
      .filter((f) => !f.hidden)
      .map((f) => Object.assign(f, { campus: k })),
  );
  const facets = new Map(all.map((f) => [f.id, f]));
  for (const [id, host] of Object.entries(db.contained)) {
    const child = facets.get(id),
      building = facets.get(host);
    if (
      child?.kind !== "poi" ||
      child.parent ||
      building?.kind !== "building" ||
      building.campus !== child.campus
    )
      continue;
    child.parent = host;
    if (!building.anonymous) child.location ||= building.name;
  }
  for (const { building, place } of mealServices) {
    if (!building || !place || !facets.has(building) || !facets.has(place))
      continue;
    const hall = facets.get(building),
      restaurant = facets.get(place);
    restaurant.parent = building;
    hall.restaurants ??= [];
    hall.restaurants.push(place);
  }
  const entries = Object.entries(R).flatMap(([fid, b]) =>
    Object.entries(b.floors).flatMap(([floor, m]) =>
      Object.keys(m.rooms).map((code) => ({
        fid,
        code,
        floor,
        key: clean(code),
        campus: facets.get(fid).campus,
      })),
    ),
  );
  entries.push(
    ...policy.courseRooms.map((e) => ({
      ...e,
      key: clean(e.code),
      campus: facets.get(e.fid).campus,
      scheduleOnly: true,
    })),
  );
  const byRoom = new Map(entries.map((e) => [e.key, e]));
  if (byRoom.size !== entries.length)
    throw new Error("Duplicate normalized room code");
  const lessons = classroomSchedules(entries, signal, refreshAgendas);
  const media = matchMedia("(max-width: 800px)");
  const st = {
    line: "",
    station: "",
    tripReturn: null,
    org: "",
    publisher: "",
    event: "",
    mode: lite ? "2d" : "3d",
    preferred: lite ? "2d" : "3d",
    campus: areaOrder[0],
    scope: "all",
    tab: "places",
    selected: "",
    room: "",
    floor: "",
    newsFilter: "stories",
    topic: "全部",
    story: "",
    spread: "",
    date: snapshot,
    time: projectDate(new Date())[1],
    filter: "all",
    query: "",
    ...schedule.defaultTrip,
    rideKey: "",
    stopIdx: null,
    layers: {
      labels: true,
      gates: true,
      service: true,
      notices: true,
      candidates: false,
    },
    savedPlace: null,
  };
  let syncing = true,
    replaceNext = false,
    stackLevel = 0;
  let timetableStatus = "loading";
  const noticesOf = (id) => visibleNotices(st.date, st.time, id);
  const current = () => facets.get(st.selected);
  function syncSearch() {
    const x = $("#search");
    if (x.value !== st.query) x.value = st.query;
    $("#clear").hidden = !st.query;
    $("#slash").hidden = !!st.query;
  }
  function resetQuery() {
    st.query = "";
    st.filter = "all";
    syncSearch();
  }
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => {
      el.hidden = true;
    }, 3800);
  }
  const source = (id, title, kind = "source") => {
    const v = S[id];
    if (!v) return "";
    return url(v[1], title || displayName(v[0]), kind);
  };
  function osm(f) {
    return url(osmUrl(f), t("OSM 要素", "OSM feature"), "source");
  }

  function links(anchors) {
    const a = anchors.filter(Boolean);
    return a.length ? '<div class="anchors">' + a.join("") + "</div>" : "";
  }
  function section(title, body, extra = "", klass = "") {
    return (
      '<section class="block ' +
      klass +
      '"><div class="section-title"><h3>' +
      title +
      "</h3>" +
      extra +
      "</div>" +
      body +
      "</section>"
    );
  }
  function note(body, ic = "Info", cls = "") {
    return (
      '<div class="note ' +
      cls +
      '">' +
      icon(ic, 15) +
      "<span>" +
      body +
      "</span></div>"
    );
  }
  function timetableFeedback() {
    if (timetableStatus === "ready") return "";
    if (timetableStatus === "loading")
      return `<div role="status">${note(t("正在加载校车时刻表…", "Loading shuttle schedules…"), "BusFront")}</div>`;
    return (
      `<div role="status">${note(t("校车时刻表加载失败", "Could not load shuttle schedules"), "TriangleAlert")}</div>` +
      btn(
        "retry-timetable",
        "",
        t("重试加载校车时刻表", "Retry loading shuttle schedules"),
        "inline-action",
      )
    );
  }
  function dateBadge() {
    return btn(
      "time",
      "",
      "" + compactDate(st.date) + " · " + st.time + icon("ChevronDown", 13),
      "date-badge",
      t("切换查看时间", "Change date and time"),
    );
  }
  function hint(text, more = "") {
    return '<p class="description">' + esc(text) + "</p>" + more;
  }

  function badge(text, cls = "neutral") {
    return '<span class="badge ' + cls + '">' + esc(text) + "</span>";
  }
  const dateType = () => {
    const d = B.dates[st.date];
    return !d
      ? t("日期未收录", "Date unavailable")
      : examDay(st.date)
        ? t("研考期间", "Graduate entrance exam period")
        : d[1] === "summer"
          ? t("暑期", "Summer break")
          : d[2] === "holiday"
            ? t("节假日", "Holiday")
            : d[2] === "makeup"
              ? t("调休上课", "Makeup class day")
              : t("学期中", "During term");
  };
  function setPlace(fid, room = "", preserve = false) {
    const f = facets.get(fid);
    if (!f) return false;
    const entry = byRoom.get(clean(room));
    st.story = "";
    st.spread = "";
    st.selected = fid;
    st.campus = f.campus;
    st.scope = f.campus;
    st.room = entry?.fid === fid ? entry.code : "";
    st.floor = st.room ? entry.floor : "";
    if (!preserve) {
      st.tab = "places";
      st.mode = st.preferred;
      st.stopIdx = null;
      resetQuery();
    }
    if (f.kind === "candidate") st.layers.candidates = true;
    return true;
  }
  let returnView = null;
  function pick(fid, room = "", action = "focus") {
    if (!syncing && !st.selected && st.tab === "places" && !st.query) {
      const { campus, scope, filter, preferred } = st;
      const { cx, cy, zoom } = view.v;
      returnView = {
        campus,
        scope,
        filter,
        preferred,
        camera: { cx, cy, zoom },
      };
      try {
        history.replaceState({ ...history.state, mapView: returnView }, "");
      } catch {}
    }
    const changed = fid !== st.selected || room !== st.room;
    if (!setPlace(fid, room)) return;
    if (!syncing && changed && action !== "keep")
      reportMapAction(st.room ? "room" : "place");
    else if (!syncing && changed && st.room) reportMapAction("room");

    $("#atlas").classList.remove("folded");
    normalSheet();
    render(action);
  }
  function chooseRoom(code) {
    const rec = byRoom.get(clean(code));
    if (rec)
      pick(rec.fid, rec.code, rec.fid === st.selected ? "keep" : "focus");
  }
  function browse(ky = st.campus, filter = "all") {
    if (!C[ky]?.features) {
      openTransit(stopByCampus[ky], 1);
      return;
    }
    if (st.campus !== ky) st.mode = st.preferred;
    st.story = "";
    st.spread = "";
    st.tab = "places";
    st.topic = "全部";
    st.campus = ky;
    st.scope = ky;
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.stopIdx = null;
    st.mode = st.preferred;
    resetQuery();
    st.filter = filter;
    normalSheet();
    render("reset");
  }
  function panorama(scope = "all") {
    if (!["all", "city", "core"].includes(scope)) return;
    st.story = "";
    st.spread = "";
    st.topic = "全部";
    st.scope = scope;
    st.mode = st.preferred;
    st.tab = "places";
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.stopIdx = null;
    resetQuery();
    normalSheet();
    render("reset");
  }
  function panoramic() {
    return Object.hasOwn(view.world.extents, st.scope);
  }
  function normalSheet() {
    $("#atlas").classList.remove("expanded", "collapsed");
  }
  function setFallback() {
    st.mode = "2d";
    st.preferred = "2d";
    $("#atlas").classList.add("gpu-lost");
    toast(
      t(
        "当前环境无法显示 3D，已切换至平面地图。搜索、教室和校车仍可用。",
        "3D is unavailable on this device. The map switched to 2D. Search, classrooms, and shuttles are still available.",
      ),
    );
    render("reset");
  }
  const feed = stories(st, db, articleIndex, facets);
  function openStory(id) {
    const a = news.get(id);
    if (!a && !records.reading?.[id]) return false;
    location.assign(a?.external ? a.url : "/news/" + encodeURIComponent(id));
    return true;
  }
  function openFeed(filter = "stories") {
    location.assign(filter === "effects" ? "/news?kind=通知" : "/news");
  }
  const view = new Viewer(
    db,
    bytes,
    (id) => {
      if (!id) {
        releaseVenue();
        return;
      }
      if (st.story && news.get(st.story)?.places.includes(id))
        openStory(st.story, id, true);
      else pick(id);
    },
    setFallback,
    (key) => browse(key),
  );
  const overviewTool = $("#overview-tool");
  view.transit = new TransitLayer(
    $("#mapview"),
    (name) => routeAction("station", name),
    (id) => pick(id),
  );
  view.onRide = (ride) => {
    reportMapAction("route");
    openTransit(ride.from, ride.to, ride.key);
  };
  bindPreview(
    view,
    (id) => {
      const f = facets.get(id);
      if (!f) return "";
      const title = "<b>" + esc(placeTitle(f)) + "</b>";
      if (f.restaurants)
        return (
          title +
          "<span>" +
          esc(joinNames(f.restaurants.map((k) => placeName(facets.get(k))))) +
          "</span>"
        );
      const mark = view.transitMarks?.get(id);
      if (f.publicStop)
        return title + t("<span>公交站</span>", "<span>Bus stop</span>");
      if (f.kind === "stop")
        return (
          "<b>" + esc(mark ? busStopName(mark) : shortName[f.campus]) + "</b>"
        );
      const slots = availability(f, st.date, st.time);
      const row = slots.find((r) => r.periods?.length) || slots[0];
      const detail = f.external
        ? esc(displayName(f.location))
        : outdoors(f)
          ? ""
          : row?.periods?.length
            ? placeTime(f, false)
            : "";
      return title + detail;
    },
    signal,
  );
  function openFeeder(name, id) {
    const line = schedule.feeders[name];
    if (!line) return;
    resetQuery();
    normalSheet();
    Object.assign(st, {
      tab: "feeder",
      scope: "all",
      feeder: name,
      boarding: line.stops.includes(id) ? id : line.stops[0],
      selected: "",
      story: "",
      spread: "",
      room: "",
      floor: "",
      stopIdx: null,
    });
    render("reset");
  }
  function openNetwork(line = "", station = "") {
    if (!validNetwork(line, station)) return;
    resetQuery();
    normalSheet();
    Object.assign(st, {
      tab: "network",
      scope: "all",
      line,
      station,
      selected: "",
      room: "",
      story: "",
      spread: "",
      floor: "",
      stopIdx: null,
    });
    render("reset");
  }
  const mealPanel = menus({
    st,
    section,
    badge,
    dateBadge,
    hint,
    links,
    source,
  });
  const directory = catalogue({
    mealPanel,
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
  });
  function describePlace(f) {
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
  function featureRow(f, extra = "") {
    const count = feed.tagged(f).length;
    const old = db.directory[f.id].former;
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
  function roomRow(e) {
    return btn(
      "room",
      e.code,
      placeGlyph("class") +
        '<span class="grow"><strong>' +
        esc(e.code) +
        "</strong><small>" +
        shortName[e.campus] +
        " · " +
        esc(labelOf(facets.get(e.fid))) +
        " · " +
        floorLabel(e.floor) +
        (e.scheduleOnly ? t(" · 仅课表", " · Schedule only") : "") +
        "</small></span>" +
        icon("ChevronRight", 15),
      "result",
      t("查看教室 ", "Open classroom ") + e.code,
    );
  }
  // A bus stop is a dated service reference. It may be a building or
  // just a description, and can change with the trip's source timetable.
  function datedStops(term) {
    const parts = term.match(
      /^(.*?)(?:校车站点?|班车站点?|校车乘车点|班车乘车点|乘车点|校车|班车|shuttle(?:bus)?(?:stops?)?|boardingstops?)$/i,
    );
    if (!parts) return null;
    const sites = Object.keys(schedule.areas);
    const scope = parts[1]
      ? sites.find((k) =>
          campusNames(k).some((name) => clean(name) === parts[1]),
        )
      : "all";
    if (!scope) return null;
    const groups = sites
      .map((k) => ({ k, refs: boardingReferences(B, st.date, k) }))
      .filter((g) => g.refs.length);
    const selected = groups.filter((g) => scope === "all" || g.k === scope);
    const refs = selected.flatMap((g) => g.refs);
    const pins = refs
      .filter((r) => r.fid)
      .map((r) => ({
        fid: r.fid,
        label: placeName(facets.get(r.fid)),
        board: true,
      }));
    return { groups, scope, selected, refs, pins };
  }
  function stopDirectory(board) {
    const { scope, groups, selected, refs, pins } = board;
    const select = (k, title) =>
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
  let aedOrigin;
  function nearbyAED(places) {
    const [x, y] = aedOrigin?.point || view.world.index[st.campus].mid;
    const distance = (f) => {
      const [a, b] = view.world.byId.get(f.id).p;
      return Math.hypot(a - x, b - y);
    };
    return places
      .filter((f) => Object.hasOwn(policy.aed, f.id))
      .map((f) => ({ f, meters: distance(f) }))
      .sort((a, b) => a.meters - b.meters);
  }
  function showAED() {
    st.aed = !st.aed;
    render("keep", true);
  }
  $("#when").insertAdjacentHTML(
    "beforebegin",
    btn(
      "aed",
      "",
      "AED",
      "",
      t("查看全部 AED", "Show all AED locations"),
      'id="aed-tool"',
    ),
  );
  function searchResults(q) {
    if (aedQuery.test(q)) {
      const nearest = nearbyAED(all);
      return {
        places: nearest.map((a) => a.f),
        pins: nearest.map(({ f }, i) => ({
          fid: f.id,
          label: [labelOf(f), displayName(policy.aed[f.id])]
            .filter(Boolean)
            .join(" · "),
          full: [placeTitle(f), displayName(policy.aed[f.id]), "AED"]
            .filter(Boolean)
            .join(" "),
          aed: true,
        })),
        matches: [],
        stations: [],
        stories: [],
        menus: [],
        rel: { pins: [], org: [], events: [] },
      };
    }
    q = roomAddress(q);
    const term = clean(q),
      rel = relationSearch(q);
    const { key, options, ambiguous, prefixes, site, siteName } = mapRoomChoice(
      q,
      byRoom,
    );
    const exact = byRoom.get(key);
    const matches = term
      ? entries
          .filter(
            (r) =>
              r.key.startsWith(key) ||
              options.includes(r.key) ||
              prefixes?.some((p) => r.key.startsWith(p)),
          )
          .sort((a, b) =>
            a.code.localeCompare(b.code, "zh-CN", { numeric: true }),
          )
      : [];
    const { places, exactPlaces } = matchPlaces(
      all,
      term,
      site,
      matches.length > 0,
      st.layers.candidates,
    );
    const stations = Object.keys(stops).filter((id) =>
      [
        stops[id],
        stopName(id),
        busStopName(stops[id]),
        busStopName(stopName(id)),
      ].some((name) =>
        [name, name + "校车站", name + "班车站", name + " shuttle stop"].some(
          (label) => clean(label).includes(term),
        ),
      ),
    );
    const stories =
      places === exactPlaces
        ? [...new Set(places.flatMap((f) => feed.tagged(f)))].sort((a, b) =>
            b.published.localeCompare(a.published),
          )
        : term
          ? feed.matches(q)
          : [];
    const menus = findMenus(q);
    // One selectable map callout per campus. Never collapse differently
    // named venues in the same campus to the first text match.
    const board = datedStops(term);
    let pins = [];
    if (board) pins = board.pins;
    else if (ambiguous || site) {
      pins = matches.map((r) => ({
        fid: r.fid,
        room: r.code,
        label: shortName[r.campus] + " · " + r.code,
      }));
      const annex = site && places.find((f) => f.key === site);
      if (annex) pins.push({ fid: annex.id, label: placeName(annex) });
    } else if (
      places.length > 1 &&
      places.length <= 8 &&
      places.every((f) => f.campus === places[0].campus) &&
      (places === exactPlaces ||
        places.every((f) =>
          [f.name, labelOf(f), placeTitle(f)].some((name) =>
            clean(name).includes(term),
          ),
        ))
    ) {
      pins = places.map((f) => ({ fid: f.id, label: labelOf(f) }));
    } else if (
      places.length >= 2 &&
      places.length <= 8 &&
      new Set(places.map((f) => f.campus)).size === places.length &&
      places.every((f) => !f.archived)
    ) {
      pins = places.map((f) => ({
        fid: f.id,
        label: f.external
          ? t("校外 · ", "Off campus · ") + placeName(f)
          : placeName(f).includes(shortName[f.campus])
            ? placeName(f)
            : shortName[f.campus] + " · " + placeName(f),
      }));
    } else if (term.length >= 2) {
      const direct = places.filter(
        (f) => !f.archived && !f.hidden && f.name.endsWith(term),
      );
      if (
        direct.length >= 2 &&
        new Set(direct.map((f) => f.campus)).size === direct.length
      ) {
        pins = direct.map((f) => ({
          fid: f.id,
          label: placeName(f).replace(
            campusFull[f.campus],
            shortName[f.campus],
          ),
        }));
      }
    }
    if (
      !pins.length &&
      !board &&
      !matches.length &&
      !places.length &&
      rel.pins.length
    )
      pins = rel.pins;
    return {
      tagged: places === exactPlaces ? places.map((f) => f.id) : [],
      term,
      rel,
      exact,
      matches,
      places,
      stations,
      stories,
      menus,
      ambiguous,
      pins,
      board,
      siteName,
    };
  }
  function results(
    q,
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
    } = searchResults(q),
  ) {
    if (board) return stopDirectory(board);
    if (aedQuery.test(q)) {
      const rows = nearbyAED(places).map(({ f, meters }, i) =>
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
  function empty(t, desc) {
    return (
      '<div class="empty">' +
      icon("SearchX", 26) +
      "<b>" +
      esc(t) +
      "</b><p>" +
      esc(desc) +
      "</p></div>"
    );
  }
  function stationRow(id) {
    const n = busStopName(stopName(id));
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
  function boardingRow(x, inside = false) {
    const start = x.out[0];
    const [a, b] = start ? [x.id, start] : [x.in[0], x.id];
    const show =
      !inside && x.fid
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

  function previewNotice(n) {
    if (!noticesOf(null).includes(n)) {
      st.date = n.date;
      st.time = n.time;
    }
    if (n.bus) {
      st.rideKey = "";
      openTransit(...n.bus);
      return;
    }
    if ([41, 101].includes(n.source)) {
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
    const name =
      busStopName(stopName(from)) + " → " + busStopName(stopName(to));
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
  const {
    openTransit,
    stopName,
    departuresAt,
    boardingMenu,
    jumpStop,
    setStop,
    busTab,
    getOptions,
    selectedTrip,
    travel,
    recordedTime,
  } = shuttlePanel({
    B,
    st,
    resetQuery,
    normalSheet,
    render,
    pick,
    C,
    facets,
    setPlace,
    toast,
    links,
    source,
    badge,
    note,
    dateBadge,
    dateType,
    timetableFeedback,
    empty,
    alternate,
    section,
    hint,
  });
  function modal(title, body) {
    setContent(
      $("#modal-inner"),
      '<div class="modal-head"><h2 id="modal-title">' +
        esc(title) +
        "</h2>" +
        iBtn("close", "", "X", t("关闭", "Close"), "circle-button") +
        '</div><div class="modal-content">' +
        body +
        "</div>",
    );
    if (!$("#modal").open) $("#modal").showModal();
    $("#modal-inner .modal-content").scrollTop = 0;
  }
  function scheduleModal() {
    modal(t("校车时刻表", "Shuttle timetable"), busTab());
    $("#modal .modal-content").dataset.timetablePanel = "";
  }
  function refreshScheduleModal() {
    const panel = $("#modal[open] [data-timetable-panel]");
    if (st.tab !== "bus" || !panel) return;
    const active = document.activeElement;
    const control = panel.contains(active) ? active.id : "";
    setContent(panel, busTab());
    if (control)
      panel.querySelector("#" + control)?.focus({ preventScroll: true });
  }
  function leavePage() {
    if (syncing || !location.pathname.startsWith("/campus/map")) return;
    const u = new URL(location.href);
    if (u.searchParams.get("panel") !== "place") return;
    u.searchParams.delete("panel");
    u.searchParams.delete("section");
    history.replaceState({ ...history.state, venuePage: false }, "", u);
  }
  $("#modal").addEventListener("cancel", leavePage);
  function closeModal() {
    if ($("#modal").open) {
      leavePage();
      $("#modal").close();
    }
  }
  const picker = document.createElement("div");
  picker.id = "map-calendar";
  picker.popover = "manual";
  picker.setAttribute("aria-label", t("日期与时间", "Date and time"));
  $("#atlas").append(picker);
  let month, anchor;
  const chooser = $("#map-menu");
  const dock = $(".panel-top");
  dock.id = "search-dock";
  $("#shell").append(dock);
  chooser.append($("#tabs"));
  $("#layer-tool").setAttribute(
    "aria-label",
    t(
      "校区、地铁、教室、校车与动态",
      "Campuses, metro, classrooms, shuttles, and updates",
    ),
  );
  dock.insertAdjacentHTML(
    "beforeend",
    '<button type="button" id="place-filter" aria-label="' +
      attr(t("筛选地点", "Filter places")) +
      '" popovertarget="filter-menu">' +
      icon("SlidersHorizontal", 17) +
      '</button><div id="filter-menu" popover="auto"></div>',
  );
  $("#place-filter").addEventListener("click", () => {
    const rect = dock.getBoundingClientRect();
    Object.assign($("#filter-menu").style, {
      top: rect.bottom + 7 + "px",
      left: rect.left + "px",
    });
  });
  chooser.popover = "manual";
  listen(
    document,
    "pointerdown",
    (e) => {
      for (const [menu, trigger] of [
        [picker, anchor],
        [chooser, $("#layer-tool")],
      ]) {
        if (
          menu.matches(":popover-open") &&
          !menu.contains(e.target) &&
          !trigger?.contains(e.target)
        )
          menu.hidePopover();
      }
    },
    true,
  );
  const { paintMonth, iso } = calendarGrid({ st, picker });
  function positionMenu(menu, button) {
    if (!menu.matches(":popover-open")) return;
    const r = button.getBoundingClientRect();
    menu.style.top = Math.round(r.bottom + 7) + "px";
    menu.style.setProperty("--picker-top", menu.style.top);
    menu.style.right =
      Math.max(
        8,
        Math.min(innerWidth - menu.offsetWidth - 8, innerWidth - r.right),
      ) + "px";
  }
  function positionPicker() {
    positionMenu(picker, anchor);
    positionMenu($("#map-menu"), $("#layer-tool"));
  }
  $("#map-menu").addEventListener("toggle", (e) =>
    $("#layer-tool").setAttribute(
      "aria-expanded",
      String(e.newState === "open"),
    ),
  );
  function timeMenu(el) {
    if (picker.matches(":popover-open")) {
      picker.hidePopover();
      return;
    }
    chooser.hidePopover();
    anchor = el;
    month = st.date.slice(0, 7);
    paintMonth(month);
    picker.showPopover();
    positionPicker();
    anchor.setAttribute("aria-expanded", "true");
    picker
      .querySelector(".cell[aria-pressed=true]")
      ?.focus({ preventScroll: true });
  }
  picker.addEventListener("toggle", () =>
    anchor?.setAttribute(
      "aria-expanded",
      String(picker.matches(":popover-open")),
    ),
  );
  listen(window, "resize", positionPicker);
  picker.addEventListener("keydown", (e) => {
    const delta = { ArrowUp: -7, ArrowDown: 7, ArrowRight: 1, ArrowLeft: -1 }[
      e.key
    ];
    if (!delta || !e.target.matches(".cell")) return;
    e.preventDefault();
    routeAction(
      "pick-day",
      iso(new Date(Date.parse(e.target.dataset.v) + delta * 86400000)),
    );
  });
  function applyTime(d, time) {
    if (!cleanDate(d) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      toast(t("请填写完整日期和时间", "Enter a complete date and time"));
      return;
    }
    st.tripReturn = null;
    st.date = d;
    st.time = time;
    st.stopIdx = null;
    st.rideKey = "";
    if (st.tab === "bus") {
      st.mode = st.preferred;
      st.selected = "";
      st.room = "";
      st.floor = "";
    }
    closeModal();
    if (st.story) {
      const a = news.get(st.story);
      if (a?.runs) {
        openStory(st.story, "", false, st.spread);
        return;
      }
    }
    render();
  }
  function about() {
    modal(
      t("关于地图", "About this map"),
      hint(
        t(
          "建筑高度与站点位置供参考。校车虚线仅表示停靠顺序。",
          "Building heights and stop locations are approximate. Dashed shuttle lines show the order of stops.",
        ),
      ) +
        links([
          source("osm", "OpenStreetMap"),
          source("school", t("校方地图", "University map")),
          source("catalog", t("教务楼层图", "Registrar's floor plans")),
        ]) +
        hint(
          t(
            "补充建筑数据 © Overture Maps Foundation、Shi 等。",
            "Supplementary building data © Overture Maps Foundation and Shi et al.",
          ),
        ) +
        links([source("ov"), source("shi")]),
    );
  }
  const areaGuide = english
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
          btn(a, k, icon(ic, 19) + "<span>" + name + "</span>", "quick-entry"),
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
          .map(stationRow)
          .join(""),
      ) +
      links([source("campuses"), source("plan")])
    );
  }
  // Keep the first view about the current selection. Long lists and original
  // floor plans stay interactive in the same map, behind one deliberate action.
  const chipAction = (a, v, ic, t, primary = false) =>
    btn(
      a,
      v,
      icon(ic, 15) + esc(t),
      "slim-action" + (primary ? " emphasis" : ""),
    );

  const quickRow = (a, v, ic, t, detail = "", suffix = "") =>
    btn(
      a,
      v,
      icon(ic, 17) +
        "<span><b>" +
        esc(t) +
        "</b>" +
        (detail ? "<small>" + esc(detail) + "</small>" : "") +
        "</span>" +
        (suffix ? "<em>" + esc(suffix) + "</em>" : "") +
        icon("ChevronRight", 14),
      "slim-row",
    );
  const infoLine = (k, body) =>
    body
      ? '<div class="fact"><span>' +
        esc(k) +
        "</span><div>" +
        body +
        "</div></div>"
      : "";
  const slimHead = (title, s, kind = "MapPin", back = "reset-lens") =>
    '<div class="slim-title"><span class="slim-symbol">' +
    icon(kind, 19) +
    "</span><div><h2>" +
    esc(title) +
    "</h2>" +
    (s ? "<p>" + esc(s) + "</p>" : "") +
    "</div>" +
    iBtn(back, "", "X", t("清除选择", "Clear selection"), "slim-close") +
    "</div>";
  const smallNote = (text, flag = false) =>
    '<p class="slim-note' +
    (flag ? " warn" : "") +
    '">' +
    icon(flag ? "TriangleAlert" : "Info", 14) +
    esc(text) +
    "</p>";
  function letterModal(id) {
    const target = S[id]?.[2] || S[id]?.[1];
    if (target) location.assign(target);
  }

  const allEvents = (entries = Object.entries(records.activities)) =>
    entries
      .filter(([, e]) => (e.knownFrom || e.date) <= st.date)
      .sort(([, a], [, b]) => {
        const upcomingA = a.date >= st.date,
          upcomingB = b.date >= st.date;
        if (upcomingA !== upcomingB) return upcomingA ? -1 : 1;
        const aa = a.date + (a.hours || ""),
          bb = b.date + (b.hours || "");
        return upcomingA ? aa.localeCompare(bb) : bb.localeCompare(aa);
      });
  function activityOrganizations(events) {
    const rows = new Map();
    for (const [, e] of events)
      for (const [col, title] of [
        ["hosts", t("主办", "Host")],
        ["runners", t("承办", "Co-host")],
        ["units", t("组织方", "Organizer")],
      ]) {
        for (const id of e[col] || []) {
          if (!rows.has(id)) rows.set(id, new Set());
          rows.get(id).add(title);
        }
      }
    return [...rows]
      .map(([id, roles]) =>
        quickRow(
          "org",
          id,
          "University",
          records.orgs[id].name,
          joinNames([...roles]),
        ),
      )
      .join("");
  }
  const orgSpaces = (f) =>
    Object.entries(records.orgs).flatMap(([id, o]) =>
      (o.spaces || [])
        .filter(([fid]) => fid === f.id)
        .map(([, room, level]) => ({ id, o, room, level })),
    );
  const eventLabel = (e) =>
    e.online ? t("线上活动", "Online event") : e.label || e.room || "";
  const eventRow = ([id, e]) =>
    quickRow(
      "event",
      id,
      "CalendarDays",
      e.title,
      [
        e.date > st.date ? t("即将举行", "Upcoming") : null,
        e.date,

        eventLabel(e),
      ]
        .filter(Boolean)
        .join(" · "),
    );
  const articleRow = (a) =>
    quickRow(
      "story-all",
      a.id,
      "NotebookText",
      a.title,
      a.published + " · " + a.source,
    );
  function placedSpaces(f) {
    return orgSpaces(f)
      .map(({ id, o, room }) =>
        quickRow(
          "space",
          JSON.stringify([f.id, id, room]),
          o.glyph || "University",
          o.name + " · " + room,
          "",
          t("活动室", "Activity room"),
        ),
      )
      .join("");
  }
  function relationSearch(q) {
    const term = clean(q);
    const match = (terms) => terms.some((v) => clean(v).includes(term));
    const org = Object.entries(records.orgs).filter(([, o]) =>
      match([o.name, ...o.also]),
    );
    const events = allEvents().filter(([, e]) => match([e.title]));
    const indexed = org.find(
      ([, o]) => o.spaces && match([o.name, ...o.also]) && term.length >= 3,
    );
    const spaces = indexed?.[1].spaces || [];
    const pins = spaces.map(([fid, room]) => ({
      fid,
      label: shortName[facets.get(fid).campus] + " · " + room,
      full: placeName(facets.get(fid)) + " " + room,
    }));
    return { org, events, pins };
  }
  function relationResults(r, last = false) {
    if (last)
      return r.events.length
        ? section(
            t("相关活动", "Related events"),
            r.events.map(eventRow).join(""),
          )
        : "";
    return r.org.length
      ? section(
          t("机构", "Organizations"),
          r.org
            .map(([id, o]) =>
              quickRow(
                "org",
                id,
                o.glyph || "University",
                o.name,
                o.roomSummary ||
                  t("查看相关活动和报道", "See related events and news"),
              ),
            )
            .join(""),
        )
      : "";
  }
  function openRelation(type, id, initial = false) {
    const path =
      type === "event" && Object.hasOwn(records.activities, id)
        ? "/catalog/young-events/" + encodeURIComponent(id)
        : type === "org" && Object.hasOwn(records.orgs, id)
          ? records.orgs[id].page
          : null;
    if (!path) return false;
    if (initial) location.replace(path);
    else location.assign(path);
    return true;
  }
  function buildingList() {
    const allSites = inScope(st.scope);
    const groups = allSites
      .map((k) => [
        k,
        Object.keys(R)
          .map((fid) => facets.get(fid))
          .filter((f) => f.campus === k)
          .sort((a, b) => a.name.localeCompare(b.name, "zh")),
      ])
      .filter(([, fs]) => fs.length);
    const chosen = st.scope === "all";
    const reset = chosen
      ? ""
      : btn("all-classes", "", t("全部校区", "All campuses"), "inline-action");
    const extra = Array.from(
      new Set(policy.courseRooms.map((a) => a.fid)),
    ).filter((fid) => allSites.includes(facets.get(fid).campus));
    const courses = extra.length
      ? section(
          t("仅查课程", "Schedule only"),
          extra
            .map((fid) =>
              quickRow(
                "course-site",
                fid,
                "CalendarDays",
                placeName(facets.get(fid)),
                shortName[facets.get(fid).campus],
              ),
            )
            .join(""),
        )
      : "";
    const rows = groups
      .map(([k, fs]) =>
        section(
          campusFull[k],
          fs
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
  function stopPlan(r, rows) {
    const title = r
      ? r.route.map((k) => busStopName(routeLabel(k, r.table))).join(" → ")
      : busStopName(stopName(st.from)) + " → " + busStopName(stopName(st.to));
    const header = slimHead(title, "", "BusFront");
    const feedback = timetableFeedback();
    if (feedback) return header + feedback;
    const stop = r && st.stopIdx != null;
    const options = r && !stop ? departuresAt(rideStop(r, r.start)[1]) : [];
    const routes = options
      .filter((o) => o.line !== r.route.join("-"))
      .map((o) =>
        btn(
          "scheduled-trip",
          o.key,
          esc(o.via),
          "route-choice",
          o.via,
          'data-from="' + o.from + '" data-to="' + o.to + '"',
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
              "board-choice" + (i === r.start ? " boarding" : ""),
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
            esc(routeLabel(r.route[r.depart ? r.start : 0], r.table)) + "发车",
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
      (routes ? '<div class="board-routes">' + routes + "</div>" : "") +
      (stop
        ? chipAction(
            "trip-map",
            "",
            "ArrowLeft",
            t("返回线路", "Back to route"),
          )
        : "") +
      (!rows.length ? alternate() : "")
    );
  }
  function eventsAt(f) {
    return allEvents().filter(
      ([, e]) =>
        e.ids.includes(f.id) && (!st.room || e.rooms.includes(st.room)),
    );
  }
  function eventAction(f, style = "class-more") {
    const count = eventsAt(f).length;
    return count
      ? btn(
          "venue-tab",
          "events",
          icon("CalendarDays", 15) +
            t("活动 ", "Events ") +
            count +
            icon("ChevronRight", 13),
          style,
          t(
            "查看" + (st.room || f.name) + "的活动",
            "Events at " + (st.room || placeTitle(f)),
          ),
        )
      : "";
  }
  function linkedHere(f) {
    const events = eventsAt(f);
    const reading = records.reading || {};
    const stories = feed
      .tagged(f, st.room)
      .filter(
        (a) =>
          reading[a.id]?.kind !== "通知" &&
          (!st.room || a.rooms.includes(st.room)),
      );
    return { events, stories };
  }
  function releaseVenue() {
    if (st.aed) {
      view.userMoved = true;
    }
    closeModal();
    normalSheet();
    resetQuery();
    Object.assign(st, {
      selected: "",
      room: "",
      floor: "",
      story: "",
      spread: "",
      tab: "places",
      stopIdx: null,
    });
    $("#atlas").classList.remove("folded");
    const saved = returnView;
    replaceNext = true;
    if (view.userMoved) {
      render("keep");
      return;
    }
    if (!saved) {
      render("reset");
      return;
    }
    const { camera, ...origin } = saved;
    Object.assign(st, origin);
    render("keep");
    view.restore(camera);
  }
  function outdoors(f) {
    return (
      f.openSpace ||
      ["area", "road", "walkway", "gate", "door", "passage"].includes(f.kind) ||
      f.cat === "gate" ||
      /广场$|像$|公园$/.test(f.name)
    );
  }
  function inside(f) {
    const rooms = all.filter(
      (a) =>
        a.parent === f.id &&
        !f.restaurants?.includes(a.id) &&
        !a.hidden &&
        !/卫生间|厕所/.test(a.name),
    );
    const list =
      rooms
        .map((a) =>
          btn(
            "place",
            a.id,
            esc(placeName(a)) +
              "<small>" +
              esc(displayName((a.location || "").replace(f.name, ""))) +
              "</small>",
            "board-choice",
          ),
        )
        .join("") +
      orgSpaces(f)
        .map(({ id, o, room }) =>
          btn(
            "space",
            JSON.stringify([f.id, id, room]),
            esc(o.name) + "<small>" + esc(room) + "</small>",
            "board-choice",
          ),
        )
        .join("");
    return list ? '<div class="inside-list">' + list + "</div>" : "";
  }
  function placeTime(f) {
    const row = availability(f, st.date, st.time).find(
      (x) => x.periods?.length,
    );
    if (!row) return "";
    return (
      "<span>" +
      esc(displayName(row.title)) +
      "</span><strong>" +
      esc(joinNames(row.periods.map((p) => p.join("–")))) +
      "</strong>"
    );
  }
  function aedInfo(f) {
    const at = policy.aed[f.id];
    return at == null
      ? ""
      : '<p class="aed-info"><b>AED</b> ' + esc(displayName(at) || "") + "</p>";
  }
  function venueMarker(f) {
    const title =
      f.kind === "stop"
        ? busStopName(view.transitMarks?.get(f.id) || f.name)
        : st.room
          ? st.room + " · " + placeName(f)
          : f.kind === "zone" && !f.name.includes("片区")
            ? placeName(f) + t("（片区）", " (area)")
            : placeTitle(f);
    const head =
      '<div class="pin-info"><b>' +
      esc(title) +
      "</b>" +
      iBtn("release", "", "X", t("取消选择", "Clear selection"), "pin-close") +
      "</div>" +
      aedInfo(f);
    if (f.kind === "road") return head;
    if (!st.room && (f.kind === "stop" || view.transitMarks?.has(f.id)))
      return (
        head +
        (f.boardingHint
          ? "<p>" + esc(busStopDetail(f.boardingHint)) + "</p>"
          : "") +
        feederLinks(f.id, facets) +
        boardingMenu(f.id) +
        (noticesOf(f.id).length
          ? btn("venue-tab", "notices", t("通知", "Notices"), "pin-open")
          : "")
      );
    if (f.dropOnly) return head + feederLinks(f.id, facets);
    if (f.publicStop)
      return (
        head +
        '<div class="pin-row">' +
        (Object.values(schedule.feeders).some((r) => r.stops[0] === f.id)
          ? t("地铁接驳车始发站", "Metro feeder shuttle origin")
          : t("公交站", "Bus stop")) +
        (f.approximate ? t(" · 位置示意", " · Approximate location") : "") +
        "</div>" +
        feederLinks(f.id, facets)
      );
    const details =
      eventAction(f, "pin-open") +
      btn(
        "place-details",
        "",
        t("详情", "Details") + icon("ChevronRight", 13),
        "pin-open",
        t("查看" + f.name + "详情", "Details for " + placeTitle(f)),
      );
    if (f.restaurants) {
      const list = f.restaurants
        .map((id) =>
          btn("place", id, esc(placeName(facets.get(id))), "pin-restaurant"),
        )
        .join("");
      return (
        head +
        '<div class="pin-restaurants">' +
        list +
        "</div>" +
        inside(f) +
        '<div class="pin-row">' +
        details +
        "</div>"
      );
    }
    const time = outdoors(f) ? "" : placeTime(f);
    const summary =
      (f.location ? esc(displayName(f.location)) : "") +
      (time ? icon("Clock3", 14) + time : "");
    return (
      head +
      inside(f) +
      '<div class="pin-row"><div class="pin-hours">' +
      summary +
      "</div>" +
      details +
      "</div>"
    );
  }
  function classroomNotice(f, floor = st.floor) {
    const notice = noticesOf(f.id).find((n) => n.tag === "教室");
    if (!notice) return null;
    const specific = availability(f, st.date, st.time, st.room, floor).find(
      (n) => n.source === notice.source,
    );
    return specific
      ? {
          ...notice,
          label: specific.title + " · " + specific.state,
          info: specific.detail,
        }
      : notice;
  }
  function showClassCard(f) {
    return (
      !!f &&
      (venueKind(R, f) === "classroom" || (!!st.room && lessons.has(f.id)))
    );
  }
  function classCard(f) {
    const room = st.room,
      {
        floors,
        current: floor,
        codes,
      } = roomChoices(R, f.id, st.floor, room) ?? {
        floors: [],
        current: st.floor,
        codes: [],
      };
    const title = room || placeName(f);
    const sub = [
      shortName[f.campus],
      room && placeName(f),
      st.floor && st.floor + "F",
    ]
      .filter(Boolean)
      .join(" · ");
    const alert = classroomNotice(f, floor);
    const warning = alert
      ? btn(
          "notice-detail",
          alert.source,
          icon("TriangleAlert", 15) +
            esc(alert.label) +
            icon("ChevronRight", 14),
          "status-warning",
        )
      : "";
    const levels = floors
      .map((k) =>
        btn(
          "floor",
          k,
          k + "F",
          "floor-button" + (k === floor ? " on" : ""),
          t("查看 " + k + " 层", "View floor " + k),
          'aria-pressed="' + (k === floor) + '"',
        ),
      )
      .join("");
    const options = codes
      .map((k) =>
        btn(
          "room",
          k,
          esc(k),
          k === room ? "on" : "",
          "",
          'aria-pressed="' + (k === room) + '"',
        ),
      )
      .join("");
    const header = slimHead(title, sub, "GraduationCap", "release");
    const roomList = codes.length
      ? `<div class="mini-rooms" role="group" aria-label="${attr(t(floor + "F 教室", "Floor " + floor + " classrooms"))}">${options}</div>`
      : "";
    const roomPicker =
      room && roomList
        ? `<details class="room-picker" data-room-picker="${attr(f.id + "/" + floor + "/" + room)}"><summary>${t("同层教室", "Classrooms on this floor")}</summary>` +
          roomList +
          "</details>"
        : "";
    return (
      '<div class="class-card">' +
      header +
      aedInfo(f) +
      warning +
      (levels
        ? '<nav class="floor-select" aria-label="' +
          attr(t("切换楼层", "Choose a floor")) +
          '">' +
          levels +
          "</nav>"
        : "") +
      (room ? "" : roomList) +
      eventAction(f) +
      recordsAction() +
      (room
        ? agenda(f) + roomPicker
        : btn(
            "place-details",
            "",
            t("课程与动态", "Classes and updates"),
            "class-more",
          )) +
      "</div>"
    );
  }
  function lessonItems(fid, date, room) {
    return classroomLessons(lessons.get(fid, date), room, !!R[fid]);
  }
  function refreshAgendas(fid, date) {
    for (const content of $$(
      "#content .lesson-items, #modal[open] .lesson-items",
    )) {
      if (content.dataset.building === fid && content.dataset.date === date)
        setContent(content, lessonItems(fid, date, content.dataset.room));
    }
  }
  function agenda(f) {
    void lessons.load(f.id, st.date);
    const head = btn(
      "time",
      "",
      icon("CalendarDays", 14) + niceDate(st.date) + " " + weekText(st.date),
      "inline-action",
      t("选择课程日期", "Choose a class date"),
    );
    return (
      '<section class="room-agenda" aria-label="' +
      attr(t("课程表", "Class schedule")) +
      '"><div class="agenda-lead"><strong>' +
      t("课程表", "Class schedule") +
      "</strong>" +
      head +
      "</div>" +
      `<div class="lesson-items" data-building="${attr(f.id)}" data-date="${attr(st.date)}" data-room="${attr(st.room)}">` +
      lessonItems(f.id, st.date, st.room) +
      "</div></section>"
    );
  }
  function venueInfo(f) {
    const def = policy.places[f.id],
      row = db.directory[f.id];
    const at = f.external
      ? f.location
      : row?.address ||
        f.location ||
        [shortName[f.campus], catName(f.cat)].filter(Boolean).join(" · ");
    const rows = availability(f, st.date, st.time, st.room, st.floor);
    const schedule = (
      outdoors(f) || f.external ? [] : rows.filter((x) => x.periods?.length)
    )
      .map((x) => {
        const time = x.periods?.length
          ? joinNames(x.periods.map((p) => p.join("–")))
          : x.state;

        return (
          '<div class="service-period"><div><b>' +
          esc(displayName(x.title)) +
          "</b><strong>" +
          esc(time) +
          "</strong></div>" +
          "</div>"
        );
      })
      .join("");
    return (
      '<div class="venue-summary"><p>' +
      esc(displayName(at)) +
      "</p>" +
      schedule +
      "</div>"
    );
  }
  function openVenue(key = "") {
    const f = current();
    if (!f) return;
    const { events, stories } = linkedHere(f);
    const room = st.room,
      plan = venueKind(R, f) === "classroom";
    const choices = [];
    const spaces = room
      ? []
      : all.filter(
          (a) => a.parent === f.id && !a.hidden && !/卫生间|厕所/.test(a.name),
        );
    const related = room ? "" : placedSpaces(f);
    if (related)
      choices.push([
        "org",
        t("相关机构", "Related organizations"),
        () => related,
      ]);
    if (lessons.has(f.id))
      choices.push(["courses", t("课程", "Classes"), () => agenda(f)]);
    if (events.length)
      choices.push([
        "events",
        t("活动", "Events"),
        () =>
          '<div class="venue-list">' +
          events.map((a) => eventRow(a, null, f.id)).join("") +
          "</div>" +
          section(
            t("活动相关组织", "Participating organizations"),
            activityOrganizations(events),
          ),
      ]);
    if (stories.length)
      choices.push([
        "news",
        t("新闻", "News"),
        () =>
          '<div class="venue-list">' +
          stories.map((a) => articleRow(a)).join("") +
          "</div>",
      ]);
    if (spaces.length)
      choices.push([
        "spaces",
        f.openSpace
          ? t("场内地点", "Places in this area")
          : t("楼内场所", "Places in this building"),
        () =>
          spaces
            .map((a) =>
              quickRow(
                "place",
                a.id,
                catIcon(a.cat),
                placeTitle(a),
                displayName(a.location) || "",
              ),
            )
            .join(""),
      ]);
    if (
      !plan ||
      availability(f, st.date, st.time).some((row) => row.periods?.length)
    )
      choices.push([
        "info",
        t("地点信息", "Place information"),
        () => venueInfo(f),
      ]);
    const updates = Object.entries(records.reading || {})
      .filter(
        ([, a]) =>
          a.kind === "通知" &&
          a.ids.includes(f.id) &&
          a.date <= st.date &&
          (!room || a.rooms.includes(room)),
      )
      .sort(([, a], [, b]) => b.date.localeCompare(a.date));
    const currentNotices = room
      ? []
      : noticesOf(f.id).filter((n) => !letters[n.source]?.pid);
    if (updates.length || currentNotices.length)
      choices.push([
        "notices",
        t("通知", "Notices"),
        () =>
          updates
            .map(([id, a]) =>
              quickRow("story", id, "BellRing", a.title, a.date),
            )
            .join("") +
          currentNotices
            .map((n) =>
              quickRow("notice-detail", n.source, "BellRing", n.label, ""),
            )
            .join(""),
      ]);
    const preferred = plan || (room && lessons.has(f.id)) ? "courses" : "info";
    choices.sort(
      (a, b) => Number(b[0] === preferred) - Number(a[0] === preferred),
    );
    const active =
      choices.find(([k]) => k === (key || preferred)) ||
      choices.find(([k]) => k !== "org") ||
      choices[0];
    const tabs =
      choices.length > 1
        ? '<div class="venue-tabs" role="group" aria-label="' +
          attr(t("地点详情", "Place details")) +
          '">' +
          choices
            .map(([k, name]) =>
              btn(
                "venue-tab",
                k,
                name,
                k === active[0] ? "active" : "",
                "",
                'aria-pressed="' + (k === active[0]) + '"',
              ),
            )
            .join("") +
          "</div>"
        : "";
    const subtitle = [
      room && placeName(f),
      room && st.floor && floorLabel(st.floor),
    ]
      .filter(Boolean)
      .join(" · ");
    const title = room || placeTitle(f);
    const site = view.world.index[f.campus],
      frame = tileFrame(site),
      [x, y] = view.world.byId.get(f.id).p;
    const px = frame.w / 2 + (x - frame.cx) * frame.zoom,
      py = frame.h / 2 - (y - frame.cy) * frame.zoom * Math.cos(frame.tilt);
    const hero =
      '<div class="place-cover"><img alt="" src="/atlas/sites/' +
      f.campus +
      '.webp" style="width:' +
      frame.w +
      "px;left:calc(50% - " +
      px +
      "px);top:calc(50% - " +
      py +
      'px)">' +
      icon("MapPin", 28) +
      "</div>";
    if (!syncing && location.pathname.startsWith("/campus/map")) {
      const u = new URL(location.href),
        was = u.searchParams.get("panel") === "place";
      u.searchParams.set("panel", "place");
      u.searchParams.set("section", active[0]);
      history[was ? "replaceState" : "pushState"](
        { ...history.state, venuePage: true },
        "",
        u,
      );
    }
    modal(
      title,
      (room ? "" : hero) +
        '<div class="venue-body" data-section="' +
        active[0] +
        '">' +
        tabs +
        active[2]() +
        recordsAction() +
        "</div>",
    );
  }

  function compactPanel(f, r, rows, found) {
    if (st.tab === "feeder")
      return (
        slimHead(feederTitle(st.feeder), "", "BusFront", "leave-feeder") +
        feederRoute(st.feeder, st.boarding, facets)
      );
    if (st.tab === "network") return networkPanel(st, facets);
    if (st.tab === "bus") return stopPlan(r, rows);
    if (st.query) return results(st.query, found) + recordsAction();
    if (showClassCard(f)) return classCard(f);
    if (st.filter === "class") return buildingList();
    if (st.filter !== "all") {
      if (st.filter === "bus")
        return panoramic()
          ? timetableFeedback() + directory.catalog()
          : explore();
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
                  row.places.map((f) => featureRow(f)).join(""),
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
  function switchLens(key) {
    if (key === "bus" || key === "news") {
      selectTab(key);
      return;
    }
    const scope = st.scope,
      cls = key === "class";
    const keepLocal = areaOrder.includes(scope) && st.tab !== "bus";
    resetQuery();
    normalSheet();
    Object.assign(st, {
      selected: "",
      story: "",
      spread: "",
      room: "",
      floor: "",
      tab: "places",
      scope: keepLocal ? scope : "all",
      stopIdx: null,
      filter: cls ? "class" : "all",
      mode: st.preferred,
    });
    render("reset");
  }
  function extraAction(a, v, el) {
    const inModal = !!el?.closest("#modal");
    if (
      inModal &&
      ![
        "venue-tab",
        "retry-lessons",
        "more-records",
        "retry-timetable",
        "floor",
        "level",
        "layer",
        "close",
        "time",
        "topic",
        "swap",
      ].includes(a)
    )
      closeModal();
    switch (a) {
      case "more-records":
        loader.more();
        break;
      case "local-stop":
        jumpStop(+v);
        break;
      case "leave-feeder":
        pick(st.boarding);
        break;
      case "network":
        if (st.tab === "network") switchLens("places");
        else openNetwork();
        break;
      case "line":
        openNetwork(v);
        break;
      case "rail-exit":
        view.transit.focusExit(view, v);
        break;
      case "station":
        openNetwork(st.tab === "network" ? st.line : "", v);
        break;
      case "leave-network":
        switchLens("places");
        break;
      case "fold": {
        const b = $("#atlas").classList.toggle("folded");
        updateFold(b);
        view.request();
        return true;
      }
      case "course-room":
        chooseRoom(v);
        openVenue("courses");
        break;
      case "course-site":
        pick(v);
        openVenue("courses");
        break;
      case "all-lessons":
        reportMapAction("schedule");
        pick(st.selected, "", "keep");
        openVenue("courses");
        break;
      case "release":
        releaseVenue();
        break;
      case "venue-search":
        releaseVenue();
        $("#search").focus();
        break;
      case "venue-tab":
        openVenue(v);
        $("#modal [data-do=venue-tab][aria-pressed=true]")?.focus({
          preventScroll: true,
        });
        break;
      case "retry-lessons":
        if (current()) void lessons.load(st.selected, st.date, true);
        break;
      case "more-places":
        modal(
          t("浏览校园", "Browse campus"),
          panoramic() ? overviewPanel() : explore(),
        );
        break;
      case "all-classes":
        st.scope = "all";
        switchLens("class");
        break;
      case "reset-lens":
        switchLens("places");
        break;
      case "tab":
        switchLens(v);
        break;
      case "org":
      case "publisher":
      case "event":
        openRelation(a, v);
        break;
      case "space": {
        const [fid, id, room] = JSON.parse(v),
          building = facets.get(fid);
        const space = orgSpaces(building).find(
          (s) => s.id === id && s.room === room,
        );
        if (!space) break;
        const { o, level } = space;
        modal(
          room + t(" · 活动室", " · Activity room"),
          infoLine(
            t("位置", "Location"),
            esc(
              placeTitle(building) +
                " · " +
                (level ? floorLabel(level) + " · " : "") +
                room,
            ),
          ) +
            section(
              t("关联机构", "Associated organization"),
              quickRow("org", id, o.glyph || "University", o.name),
            ) +
            (o.contact
              ? links([
                  url(
                    o.contact,
                    t(
                      "查看活动室地址与联系方式",
                      "Activity room address and contact details",
                    ),
                    "source",
                  ),
                ])
              : ""),
        );
        break;
      }
      case "story-all":
        openStory(v);
        break;
      case "place-details":
        openVenue();
        break;
      case "notice-detail":
        letterModal(v);
        break;
      case "at-place":
        openVenue("news");
        break;
      case "bus-details":
        scheduleModal();
        break;
      case "retry-timetable":
        if (timetableStatus === "error") void loadTransit(true);
        break;
      default:
        return false;
    }
    return true;
  }
  function updateFold(b) {
    const panel = $("#fold-panel");
    panel.setAttribute(
      "aria-label",
      b
        ? t("展开地图面板", "Expand map panel")
        : t("收起地图面板", "Collapse map panel"),
    );
    panel.title = panel.getAttribute("aria-label");
    panel.setAttribute("aria-expanded", String(!b));
    setContent(panel, icon(b ? "ChevronDown" : "ChevronUp", 16));
  }

  const { updateCutaway } = floorControls({ st, R, view });
  const loader = recordLoader(
    signal,
    records.accept,
    () => {
      render("keep", true, false);
      const section = document.querySelector("#modal[open] .venue-body")
        ?.dataset.section;
      if (section) openVenue(section);
    },
    records.clear,
  );
  function recordsAction() {
    return loader.action
      ? btn(
          "more-records",
          "",
          t(
            loader.action,
            loader.action.startsWith("重试")
              ? "Retry loading related content"
              : "Load more related content",
          ),
          "inline-action",
        )
      : "";
  }
  function render(action = "keep", keepScroll = false, writeAddress = true) {
    if (!st.selected || st.tab !== "places") returnView = null;
    st.mode = st.preferred;
    const list = $("#content"),
      scroll = list.scrollTop;
    const atlas = $("#atlas");
    const rows = st.tab === "bus" ? getOptions() : [];
    const r = st.tab === "bus" ? selectedTrip(rows) : null;
    atlas.dataset.tab = st.tab;
    atlas.dataset.picked =
      st.selected || st.tab === "bus" || st.story ? "yes" : "no";
    atlas.dataset.stop = r && st.stopIdx != null ? "yes" : "no";
    atlas.dataset.room = st.room || "";
    onRoomChange(st.tab === "places" && !st.query ? st.room : "");

    let found =
      st.query && st.tab === "places" ? searchResults(st.query) : null;
    const selected = current();
    const targets = st.query
      ? (found?.tagged ?? [])
      : selected
        ? [selected.id]
        : [];
    const children = targets.length
      ? all.filter((f) => targets.includes(f.parent)).map((f) => f.id)
      : [];
    if (
      loader.select(found?.term ?? st.query, [...targets, ...children]) &&
      found
    )
      found = searchResults(st.query);
    const searchingAED = found?.pins[0]?.aed;
    const searchPins = !searchingAED && found?.pins.length ? found.pins : null;
    const pinAreas = new Set(
      searchPins?.map((pin) => facets.get(pin.fid).campus),
    );
    const pinScope =
      found?.board?.scope || (pinAreas.size === 1 ? [...pinAreas][0] : "all");
    syncSearch();

    setContent($("#when"), icon("Clock3", 19));
    $("#when").title =
      st.date + " " + st.time + t(" · 北京时间", " · China Standard Time");
    $("#when").setAttribute(
      "aria-label",
      t("日期与时间 ", "Date and time ") + st.date + " " + st.time,
    );
    setContent($("#layer-tool"), icon("Layers", 19));
    setContent($("#rail-picker"), railPicker(st));
    const nav = (key, text, title, active, action = "campus") =>
      btn(
        action,
        key,
        text,
        "campus" + (active && st.tab !== "network" ? " active" : ""),
        title,
        'aria-pressed="' + active + '"',
      );
    setContent(
      $("#campuses"),
      nav(
        "all",
        t("全校", "All campuses"),
        t("查看所有校区", "View all campuses"),
        searchPins || found?.board
          ? pinScope === "all"
          : panoramic() || st.spread === "all",
        found?.board ? "board-area" : "range",
      ) +
        areaOrder
          .map((k) =>
            nav(
              k,
              shortName[k],
              campusFull[k],
              searchPins || found?.board
                ? pinScope === k
                : (st.spread || st.scope) === k,
              found?.board ? "board-area" : "campus",
            ),
          )
          .join(""),
    );
    $("#ranges").replaceChildren();
    overviewTool.hidden =
      st.tab !== "places" || st.scope === "all" || !!st.query || !!st.story;

    const lens =
      st.tab === "bus" || st.tab === "feeder"
        ? "bus"
        : st.filter === "class" || (showClassCard(current()) && !st.story)
          ? "class"
          : "places";
    atlas.dataset.lens = lens;
    atlas.dataset.picked =
      st.selected || st.tab === "bus" || st.story ? "yes" : "no";
    atlas.dataset.card =
      st.tab === "network" || st.tab === "feeder"
        ? "list"
        : st.story
          ? "story"
          : st.tab === "bus"
            ? "bus"
            : showClassCard(current())
              ? "room"
              : st.selected
                ? "place"
                : st.tab === "news" || st.filter !== "all" || st.query
                  ? "list"
                  : "home";
    setContent(
      $("#tabs"),
      [
        ["class", t("教室", "Classrooms"), "GraduationCap"],
        ["bus", t("校车", "Shuttles"), "BusFront"],
        ["news", t("动态", "Updates"), "NotebookText"],
      ]
        .map(([k, name, ic]) =>
          btn(
            "tab",
            k,
            icon(ic, 16) + name,
            k === lens || st.tab === k ? "active" : "",
          ),
        )
        .join(""),
    );
    $("#place-filter").classList.toggle("on", st.filter !== "all");
    setContent(
      $("#filter-menu"),
      [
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
      ]
        .map((k) =>
          btn(
            "map-filter",
            k,
            icon(catIcon(k), 16) + catName(k),
            "",
            "",
            'aria-pressed="' + (st.filter === k) + '"',
          ),
        )
        .join(""),
    );
    updateFold(atlas.classList.contains("folded"));
    const f = current();
    if (searchPins || found?.board) {
      const fit = searchPins
        ? t(
            `查看 ${searchPins.length} 处位置`,
            "Show " + countLabel(searchPins.length, "", "location"),
          )
        : areaOrder.includes(pinScope)
          ? t("仅看校区", "Only this campus")
          : timetableStatus === "ready"
            ? t("未标站台", "No mapped stops")
            : t("查看校区范围", "Fit campus");
      setContent(
        $("#ranges"),
        btn("map", "fit", icon("Scan", 14) + fit, "range chosen") +
          (!found?.board || pinScope === "all"
            ? btn("range", "all", t("退出搜索", "Exit search"), "range")
            : btn(
                "board-area",
                "all",
                t("全部乘车点", "All boarding stops"),
                "range",
              )),
      );
    }
    const pin = atlas.dataset.card === "place";
    $("#venue-pin").hidden = !pin;
    $("#venue-search").hidden = true;
    $("#panel").hidden = pin || atlas.dataset.card === "home";
    if (pin) {
      setContent($("#venue-pin"), venueMarker(f));
      setContent($("#venue-search"), icon("Search", 19));
    }
    const openRoomPicker =
      list.querySelector(".room-picker[open]")?.dataset.roomPicker;
    setContent(list, pin ? "" : compactPanel(f, r, rows, found));
    const roomPicker = list.querySelector(".room-picker");
    if (roomPicker && roomPicker.dataset.roomPicker === openRoomPicker)
      roomPicker.open = true;
    if (st.tripReturn && st.tab === "places" && st.room) {
      list.insertAdjacentHTML(
        "afterbegin",
        btn(
          "return-stop",
          "",
          icon("ChevronLeft", 15) + esc(st.tripReturn.text),
          "inline-action back-ride",
          t("返回校车站", "Back to shuttle stop"),
        ),
      );
    }
    const activeRoom = list.querySelector(".mini-rooms .on");
    if (activeRoom) {
      const box = activeRoom.parentElement;
      if (
        box.scrollHeight > box.clientHeight ||
        box.scrollWidth > box.clientWidth
      ) {
        const outer = box.getBoundingClientRect(),
          inner = activeRoom.getBoundingClientRect();
        box.scrollLeft =
          inner.left - outer.left + (inner.width - outer.width) / 2;
        box.scrollTop =
          inner.top - outer.top + (inner.height - outer.height) / 2;
      }
    }
    $("#search").placeholder = media.matches
      ? t("搜索地点、教室", "Search map")
      : lens === "class"
        ? t("输入教室编号或教学楼", "Room or building")
        : t("搜地点、教室、活动或车站", "Places, rooms, stops");
    list.scrollTop = keepScroll ? scroll : 0;
    $("#legendbox").hidden = !(
      st.layers.candidates &&
      C[st.campus].features.some((f) => f.kind === "candidate")
    );
    if (!$("#legendbox").hidden)
      setContent(
        $("#legendbox"),
        "<i></i>" +
          t("候选轮廓 · 待核实", "Estimated building outlines · Unverified"),
      );
    const transitMarks = new Map(
      areaOrder
        .flatMap((k) => boardingReferences(B, st.date, k))
        .filter((x) => x.fid)
        .map((x) => [x.fid, busStopName(x.label)]),
    );
    const mapState = {
      ...st,
      shuttles: upcomingShuttles(B, st.date, st.time),
      venuePin: atlas.dataset.card === "place",
      wideFilter:
        panoramic() && st.tab === "places" && st.filter !== "all"
          ? new Set(
              directory.groups().flatMap((g) => g.places.map((f) => f.id)),
            )
          : null,
      transitMarks,
      newsIds: new Set(),
      alertIds: new Set(),
    };
    if (searchPins || found?.board) {
      mapState.scope = areaOrder.includes(pinScope) ? pinScope : "all";
      if (mapState.scope !== "all") mapState.campus = pinScope;
      mapState.searchPins = searchPins;
    }
    if (st.filter === "class") mapState.wideFilter = new Set(Object.keys(R));
    if (
      R[f?.id]?.floors[st.floor] &&
      st.tab === "places" &&
      !st.story &&
      !st.query
    ) {
      const building = view.world.byId.get(f.id);
      if (building.indoor) mapState.indoor = true;
      else if (!pendingFloors.has(f.id)) {
        pendingFloors.add(f.id);
        buildingFloors(f.id)
          .then(
            (plans) => {
              if (signal.aborted) return;
              building.indoor = plans;
              if (st.selected === f.id) render("keep", true);
            },
            () => {
              if (!signal.aborted && st.selected === f.id)
                toast(t("楼层图加载失败", "Could not load the floor plan"));
            },
          )
          .finally(() => pendingFloors.delete(f.id));
      }
    }
    mapState.floor =
      st.room && !R[st.selected]
        ? ""
        : mapLevel(
            f,
            st.story ? news.get(st.story) : null,
            byRoom,
            st.floor,
            facets,
          );
    if (st.tab === "bus" && r && st.stopIdx === null) mapState.scope = "all";
    const estimate = st.tab === "bus" ? platformEstimate(r) : null;
    $("#aed-tool").setAttribute("aria-pressed", String(!!st.aed));
    if (st.aed || searchingAED)
      mapState.aedPins = Object.entries(policy.aed).flatMap(([fid, at]) => {
        const f = facets.get(fid);
        return f && fid !== st.selected
          ? [
              {
                fid,
                aed: true,
                label: at ? labelOf(f) + " · " + displayName(at) : labelOf(f),
                full: placeName(f) + " " + (displayName(at) || "AED"),
              },
            ]
          : [];
      });
    view.transit.set(st);
    view.show(
      mapState,
      estimate ? { ...r, platformArrival: estimate.value } : r,
      action,
    );
    updateCutaway(f);
    if (writeAddress) syncAddress(r);
  }
  function selectTab(key) {
    if (key === "bus") {
      if (st.tab === "feeder") {
        openTransit(st.from, st.to);
        scheduleModal();
        return;
      }
      if (st.tab === "bus") {
        scheduleModal();
        return;
      }
      const f = current();
      if (f && stopByCampus[f.campus]) {
        travel(f);
        return;
      }
      if (panoramic() && !st.selected) {
        openTransit(st.from, st.to);
        return;
      }
      const sid = stopByCampus[st.campus] || st.from;
      openTransit(
        sid,
        stopOptions.find((k) => rideOptions(B, st.date, sid, k).length) ??
          st.to,
      );
      return;
    }
    if (key === "news") {
      st.topic = "全部";
      openFeed("stories");
      return;
    }
    if (st.story && st.selected) {
      pick(st.selected);
      return;
    }
    if (st.tab === "places" && st.selected) {
      browse(st.campus);
      return;
    }
    if (panoramic()) {
      panorama(st.scope);
      return;
    }
    if (
      st.tab !== "places" &&
      st.savedPlace &&
      facets.get(st.savedPlace.fid)?.campus === st.campus
    ) {
      pick(st.savedPlace.fid, st.savedPlace.room);
      return;
    }
    browse();
  }
  function browseMeals() {
    st.story = "";
    st.spread = "";
    st.tab = "places";
    st.scope = "all";
    st.mode = st.preferred;
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.stopIdx = null;
    resetQuery();
    st.filter = "food";
    normalSheet();
    render("reset");
  }
  function routeAction(a, v, el) {
    if (a !== "fold" && a !== "map" && a !== "view" && a !== "close")
      $("#atlas").classList.remove("folded");
    if (extraAction(a, v, el)) return;
    switch (a) {
      case "floor-close":
        pick(st.selected, "", "keep");
        break;
      case "aed-focus": {
        if (st.aed) {
          pick(v);
          break;
        }
        const [x, y] = view.world.byId.get(v).p,
          zoom = 1.35;
        view.moveTo(
          { cx: x - view.sidebarWidth() / 2 / zoom, cy: y, zoom },
          true,
        );
        break;
      }
      case "feeder":
        openFeeder(v, el.dataset.boarding || st.selected || st.boarding);
        break;
      case "aed":
        showAED();
        break;
      case "choose-map": {
        const menu = $("#map-menu");
        if (menu.matches(":popover-open")) {
          menu.hidePopover();
          break;
        }
        picker.hidePopover();
        menu.showPopover();
        positionMenu(menu, el);
        break;
      }
      case "campus":
        if (st.filter === "class" && !st.selected) browse(v, "class");
        else if (
          st.spread &&
          news.get(st.story)?.places.some((k) => facets.get(k).campus === v)
        )
          routeAction("story-spread", v);
        else if (st.tab === "news" && !st.story) openFeed(st.newsFilter, v);
        else browse(v);
        break;
      case "range":
        if (st.tab === "news" && !st.story) openFeed(st.newsFilter, v);
        else if (
          panoramic() &&
          st.tab === "places" &&
          st.filter !== "all" &&
          v !== st.scope
        ) {
          st.scope = v;
          render("reset");
        } else panorama(v);
        if (el === overviewTool) view.frame.focus({ preventScroll: true });
        break;
      case "map":
        view.ctrl(v);
        break;
      case "boarding-pin":
        pick(v);
        break;
      case "place":
        closeModal();
        pick(v);
        break;
      case "room":
        closeModal();
        chooseRoom(v);
        break;
      case "level": {
        const more = $("#modal").open;
        if (!profileLevel(db, current(), v)) break;
        reportMapAction("floor");
        st.floor = st.floor === v ? "" : v;
        st.room = "";
        render("keep", true);
        if (more) openVenue();
        if (st.floor)
          toast(
            st.mode === "3d"
              ? t(
                  `已高亮 ${v} 层 · 整层示意`,
                  `Floor ${v} highlighted · Schematic`,
                )
              : t(`楼层参考 · ${v} 层 · 整层示意`, `Floor ${v} · Schematic`),
          );
        break;
      }
      case "floor":
        if (planLevel(db, current(), v)) {
          if (st.floor !== v) reportMapAction("floor");
          st.floor = v;
          st.room = "";
          render("keep");
        }
        break;

      case "back":
        goBack(false);
        break;
      case "go-back":
        goBack(true);
        break;
      case "story":
        openStory(...v.split("|"));
        break;
      case "story-point":
        openStory(st.story, v, true);
        if (media.matches) normalSheet();
        break;
      case "story-spread": {
        const a = news.get(st.story);
        const id =
          v === "all"
            ? st.selected
            : a.places.find((k) => facets.get(k).campus === v);
        if (id) openStory(st.story, id, false, v);
        break;
      }
      case "feed":
        openFeed(v);
        break;
      case "topic":
        st.topic = v;
        render();
        break;
      case "share":
        shareLocation();
        break;
      case "saved":
        if (st.savedPlace) pick(st.savedPlace.fid, st.savedPlace.room);
        break;
      case "narrow":
        browse(v, st.filter);
        break;
      case "map-filter": {
        $("#filter-menu").hidePopover();
        const next = v === st.filter ? "all" : v;
        resetQuery();
        normalSheet();
        Object.assign(st, {
          tab: "places",
          selected: "",
          floor: "",
          room: "",
          story: "",
          spread: "",
          stopIdx: null,
          filter: next,
        });
        st.layers.labels = true;
        if (next === "gate") st.layers.gates = true;
        if (next === "bus") st.layers.service = true;
        render("keep");
        break;
      }
      case "filter":
        st.filter = v === st.filter ? "all" : v;
        if (st.filter === "gate") {
          st.layers.labels = true;
          st.layers.gates = true;
        }
        if (st.filter === "bus") {
          st.layers.labels = true;
          st.layers.service = true;
        }
        render(st.filter === "bus" ? "reset" : "keep");
        break;
      case "clear":
        st.query = "";
        syncSearch();
        render();
        $("#search").focus();
        break;
      case "notice":
        letterModal(notices[+v].source);
        break;
      case "travel":
        travel(facets.get(v));
        break;
      case "boarding":
        reportMapAction("route");
        openTransit(...JSON.parse(v));
        break;
      case "board-area": {
        st.story = "";
        st.spread = "";
        st.tab = "places";
        st.mode = st.preferred;
        st.selected = "";
        st.room = "";
        st.floor = "";
        st.stopIdx = null;
        resetQuery();
        st.query = english
          ? (v === "all" ? "" : campusFull[v] + " ") + "shuttle stops"
          : (v === "all" ? "" : schedule.areas[v].short) + "校车站";
        normalSheet();
        render("reset");
        break;
      }
      case "bus-at": {
        const ref = boardingReferences(B, st.date, campusForStop[v]).find(
          (x) => x.id === +v && x.out.length && x.fid,
        );
        if (ref) pick(ref.fid);
        else browse(campusForStop[v], "bus");
        break;
      }

      case "return-stop": {
        const r = st.tripReturn;
        if (r) {
          openTransit(r.from, r.to, r.key);
          jumpStop(r.index);
        }
        break;
      }
      case "alternative":
        reportMapAction("route");
        openTransit(...v.split(",").map(Number));
        break;
      case "trip-map":
        if (selectedTrip()) {
          st.stopIdx = null;
          st.mode = st.preferred;
          st.selected = "";
          st.room = "";
          st.floor = "";
          normalSheet();
          render("reset", true);
        }
        break;
      case "scheduled-trip":
        reportMapAction("route");
        openTransit(+el.dataset.from, +el.dataset.to, v);
        break;
      case "trip":
        reportMapAction("route");
        st.rideKey = v;
        st.stopIdx = null;
        st.mode = st.preferred;
        st.selected = "";
        st.room = "";
        st.floor = "";
        render("reset", true);
        break;
      case "swap":
        openTransit(st.to, st.from);
        if (el?.closest("#modal")) refreshScheduleModal();
        break;
      case "bus-location": {
        const r = selectedTrip();
        if (!r) break;
        if (+v === r.start) {
          st.stopIdx = null;
          st.selected = "";
          st.room = "";
          st.floor = "";
          normalSheet();
          render("reset");
        } else jumpStop(+v);
        break;
      }
      case "about":
        about();
        break;
      case "time":
        timeMenu(el);
        break;
      case "month": {
        const d = new Date(month + "-01T00:00:00Z");
        d.setUTCMonth(d.getUTCMonth() + Number(v));
        month = iso(d).slice(0, 7);
        paintMonth(month);
        picker
          .querySelector('[data-do=month][data-v="' + v + '"]')
          .focus({ preventScroll: true });
        break;
      }
      case "pick-day":
        month = v.slice(0, 7);
        applyTime(v, st.time);
        paintMonth(month);
        picker
          .querySelector(".cell[aria-pressed=true]")
          ?.focus({ preventScroll: true });
        break;
      case "pick-hour":
        picker.hidePopover();
        applyTime(st.date, v);
        break;
      case "now":
        picker.hidePopover();
        applyTime(...projectDate(new Date()));
        break;

      case "close":
        closeModal();
        break;
      case "expand": {
        const body = $("#atlas");
        if (body.classList.contains("collapsed")) normalSheet();
        else if (body.classList.contains("expanded"))
          body.classList.remove("expanded");
        else body.classList.add("expanded");
        break;
      }
    }
  }
  listen(document, "click", (e) => {
    const target = e.target.closest("[data-do]");
    if (target?.closest("#map-menu")) $("#map-menu").hidePopover();
    if (target) {
      e.preventDefault();
      routeAction(target.dataset.do, target.dataset.v, target);
    }
  });
  $("#modal").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  listen(document, "keydown", (e) => {
    if (
      (e.key === "Enter" || e.key === " ") &&
      e.target.classList.contains("room-shape")
    ) {
      e.preventDefault();
      closeModal();
      chooseRoom(e.target.dataset.v);
      return;
    }
    if (document.querySelector("dialog[open]") || e.defaultPrevented) return;
    if (
      e.key === "/" &&
      e.target.tagName !== "INPUT" &&
      !e.altKey &&
      !e.metaKey &&
      !e.ctrlKey
    ) {
      e.preventDefault();
      $("#search").focus();
      $("#search").select();
    }
    if (e.key === "Escape") {
      if ($("#filter-menu").matches(":popover-open")) return;
      if ($("#map-menu").matches(":popover-open")) {
        e.preventDefault();
        $("#map-menu").hidePopover();
        $("#layer-tool").focus();
        return;
      }
      if (picker.matches(":popover-open")) {
        e.preventDefault();
        picker.hidePopover();
        anchor.focus();
        return;
      }
      if (st.query) {
        st.query = "";
        render();
        $("#search").blur();
      } else if ($("#atlas").classList.contains("expanded")) normalSheet();
      else if (st.selected && st.tab === "places") releaseVenue();
      else if (st.selected || st.tab !== "places") goBack(!!st.story);
      else if (!panoramic()) panorama();
    }
  });
  $("#search").addEventListener("input", (e) => {
    if (st.tab === "bus" && selectedTrip()) {
      const r = selectedTrip(),
        end = recordedTime(r, r.end);
      st.tripReturn = {
        from: st.from,
        to: st.to,
        key: r.key,
        index: r.end,
        text: t(
          routeLabel(st.to, r.table) + "下车 · " + end,
          "Alight at " + busStopName(routeLabel(st.to, r.table)) + " · " + end,
        ),
      };
    }
    if (!/^(附近|nearby\b)/i.test(st.query))
      aedOrigin = { point: [view.v.cx, view.v.cy] };
    replaceNext = !!st.query;
    st.story = "";
    st.spread = "";
    st.query = e.target.value.trim().slice(0, 90);
    st.tab = "places";
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.filter = "all";
    st.mode = st.preferred;
    st.stopIdx = null;
    $("#atlas").classList.remove("collapsed");
    if (media.matches && st.query) $("#atlas").classList.add("expanded");
    render();
  });
  $("#search").addEventListener("keydown", (e) => {
    if (e.isComposing || e.key !== "Enter" || !st.query) return;
    reportMapAction("search");
    e.preventDefault();
    const x = searchResults(st.query);
    e.target.blur();
    if (x.pins[0]?.aed) {
      resetQuery();
      normalSheet();
      st.aed = true;
      render("keep", true);
      return;
    }
    const exactRail = $$(".transport-hits [data-do=station]").find((b) =>
      [b.dataset.v, englishStationName(b.dataset.v)].some(
        (name) => clean(name) === clean(st.query),
      ),
    );
    if (exactRail) {
      exactRail.click();
      return;
    }
    if (
      !x.matches.length &&
      !x.places.length &&
      $$(".transport-hits button").length === 1
    ) {
      $(".transport-hits button").click();
      return;
    }
    if (
      x.rel.org.length === 1 &&
      !x.exact &&
      !x.places.length &&
      !x.matches.length
    ) {
      openRelation("org", x.rel.org[0][0]);
      return;
    }
    if (
      !x.rel.org.length &&
      x.rel.events.length === 1 &&
      !x.places.length &&
      !x.matches.length
    ) {
      openRelation("event", x.rel.events[0][0]);
      return;
    }
    if (x.siteName && x.pins.length === 1 && !x.ambiguous) {
      pick(x.pins[0].fid);
      return;
    }
    if (x.board && x.pins.length === 1) {
      pick(x.pins[0].fid);
      return;
    }
    if (x.board || x.pins.length || x.ambiguous) {
      normalSheet();
      if (!x.pins.length && !x.board)
        toast(
          t(
            "有多个同名地点，请先选择校区和楼栋",
            "Several places share this name. Choose a campus and building.",
          ),
        );
      return;
    }
    if (!x.exact && x.matches.length > 1) {
      toast(
        t(
          "匹配到多间教室，请补全代码或从列表选择",
          "Several classrooms match. Enter the full code or choose from the list.",
        ),
      );
      return;
    }
    if (x.exact) chooseRoom(x.exact.code);
    else if (x.matches.length) chooseRoom(x.matches[0].code);
    else if (x.places.length) pick(x.places[0].id);
    else if (x.stations.length) routeAction("bus-at", x.stations[0]);
    else if (x.menus.length) browse(x.menus[0].campus, "food");
    else if (x.stories.length) openStory(x.stories[0].id);
  });
  $("#search").addEventListener("focus", () => {
    const a = $("#atlas");
    a.classList.remove("collapsed", "folded");
    updateFold(false);
    if (media.matches && a.dataset.picked === "yes")
      a.classList.add("expanded");
  });
  listen(document, "change", (e) => {
    const el = e.target;
    if (el.id === "news-campus") {
      openFeed(st.newsFilter, el.value);
    } else if (el.id === "from" || el.id === "to") {
      if (Object.hasOwn(schedule.feeders, el.value)) {
        closeModal();
        openFeeder(
          el.value,
          el.id === "from" ? schedule.feeders[el.value].transfer : "",
        );
        return;
      }
      st[el.id] = Number(el.value);
      openTransit(st.from, st.to);
      refreshScheduleModal();
    }
  });
  const handle = $("#handle");
  let handleY = null;
  handle.addEventListener("pointerdown", (e) => {
    handleY = e.clientY;
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointerup", (e) => {
    if (handleY === null) return;
    const d = e.clientY - handleY;
    handleY = null;
    if (Math.abs(d) < 22) return;
    const body = $("#atlas");
    if (d < 0) {
      if (body.classList.contains("collapsed")) normalSheet();
      else body.classList.add("expanded");
    } else if (body.classList.contains("expanded")) normalSheet();
    else body.classList.add("collapsed");
    handle.addEventListener("click", (e) => e.stopPropagation(), {
      once: true,
    });
  });
  setContent($("#search-glyph"), icon("Search", 18));
  setContent($("#clear"), icon("X", 16));
  const initialState = JSON.parse(JSON.stringify(st));
  function shareLocation() {
    const p = mapParameters(
      st,
      current(),
      st.tab === "bus" ? selectedTrip() : null,
    );
    const u = new URL(location.href);
    u.search = "";
    u.hash = p.toString();
    if (/^https?:/.test(u.protocol) && u.pathname.startsWith("/campus/map")) {
      u.hash = "";
      u.search = p.toString();
    }
    const fallback = () => {
      modal(
        t("分享位置", "Share location"),

        '<input id="share-link" readonly value="' + attr(u.href) + '">',
      );
      $("#share-link").select();
    };
    if (!navigator.clipboard?.writeText) {
      fallback();
      return;
    }
    navigator.clipboard
      .writeText(u.href)
      .then(() => toast(t("已复制位置链接", "Link copied")), fallback);
  }
  function goBack(fromStory) {
    if (stackLevel > 0 && history.state?.atlas) {
      history.back();
      return;
    }
    if (fromStory || st.tab === "news") openFeed("stories", "all");
    else if (st.tab === "bus") panorama();
    else browse();
  }
  function syncAddress(ride) {
    if (syncing) return;
    const params = mapParameters(st, current(), ride);
    // Write a navigation entry only when the user's selection changes. Search typing,
    // zooming and layer visibility do not flood browser history.
    try {
      const previous = history.state;
      const key = params.toString();
      if (previous?.atlas === key) {
        replaceNext = false;
        return;
      }
      const dest = new URL(location.href);
      if (
        dest.pathname.startsWith("/campus/map") &&
        dest.protocol !== "file:"
      ) {
        dest.search = key;
        dest.hash = "";
      } else {
        dest.search = "";
        dest.hash = key;
      }
      const replace = replaceNext || !previous?.atlas;
      const level = replace ? stackLevel : stackLevel + 1;
      history[replace ? "replaceState" : "pushState"](
        { atlas: key, level, returnView },
        "",
        dest,
      );
      stackLevel = level;
    } catch {
      /* Standalone previews in opaque-origin iframes may disable session history. */
    }
    replaceNext = false;
  }
  function loadSelection(p) {
    if (p.get("mode") === "2d") st.preferred = st.mode = "2d";
    const room = byRoom.get(roomKey(p.get("room") || "", byRoom));
    const fid = aliases.get(p.get("place"));
    const campus = p.get("campus");
    if (cleanDate(p.get("date"))) st.date = p.get("date");
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(p.get("time")))
      st.time = p.get("time");

    if (Object.hasOwn(schedule.feeders, p.get("feeder"))) {
      openFeeder(p.get("feeder"), fid);
      return;
    }
    if (p.get("tab") === "network") {
      const l = p.get("line") || "",
        n = p.get("station") || "";
      if (validNetwork(l, n)) {
        openNetwork(l, n);
        return;
      }
    }
    for (const type of ["event", "org", "publisher"])
      if (p.has(type) && openRelation(type, p.get(type), true)) return;
    if (p.get("tab") === "bus" && !p.has("from")) {
      st.tab = "bus";
      render("initial");
      return;
    }
    if (areaOrder.includes(campus)) st.scope = st.campus = campus;
    else if (Object.hasOwn(view.world.extents, p.get("scope"))) {
      st.scope = p.get("scope");
      st.campus = view.groups[st.scope]?.[0] || st.campus;
    }
    if (p.get("view") === "city" && !p.has("from")) st.scope = "all";
    const pub = p.get("publication") || p.get("news");
    if (pub && Object.hasOwn(records.reading || {}, pub)) {
      location.replace("/news/" + pub);
      return;
    }
    if (pub && news.has(pub)) {
      openStory(pub);
      return;
    }
    if (pub) {
      const record = Object.keys(S).find(
        (k) => S[k]?.[2] === base + "/news/" + pub,
      );
      const n = record && notices.find((a) => String(a.source) === record);
      if (n) {
        previewNotice(n);
        letterModal(n.source);
        return;
      }
      const e = record && exhibits.find((a) => String(a.source) === record);
      if (e?.venue && facets.has(e.venue)) {
        pick(e.venue);
        return;
      }
      toast(
        t(
          "此报道尚未核实地点，已回到地图。",
          "The location in this story is unconfirmed. Showing the campus map.",
        ),
      );
    }
    if (
      stopOptions.includes(+p.get("from")) &&
      stopOptions.includes(+p.get("to"))
    ) {
      st.from = +p.get("from");
      st.to = +p.get("to");
      st.tab = "bus";
      st.mode = st.preferred;
      st.rideKey = p.get("trip") || "";
      const requestedStop = p.get("stop");
      if (/^\d+$/.test(requestedStop || "")) st.stopIdx = +requestedStop;
      render(restoreTransitStop() || "initial");
      return;
    }
    if (p.get("tab") === "news") {
      location.replace(
        p.get("feed") === "effects" ? "/news?kind=通知" : "/news",
      );
      return;
    } else if (room) setPlace(room.fid, room.code);
    else if (fid) {
      setPlace(fid);
      if (
        planLevel(db, facets.get(fid), p.get("floor")) ||
        profileLevel(db, facets.get(fid), p.get("floor"))
      )
        st.floor = p.get("floor");
    } else if (p.has("q") || p.has("room")) {
      st.query = (p.get("q") || p.get("room") || "").trim().slice(0, 90);
    } else if (p.has("place"))
      toast(
        t(
          "没有找到这个地点，已显示校区地图。",
          "Could not find that place. Showing the campus map.",
        ),
      );
    if (
      !st.selected &&
      Object.hasOwn(categories, p.get("filter")) &&
      !["guess", "other"].includes(p.get("filter"))
    )
      st.filter = p.get("filter");
    render("initial");
  }
  let previousAddress = "";
  function start() {
    syncing = true;
    closeModal();
    normalSheet();
    const wasLost = $("#atlas").classList.contains("gpu-lost");
    Object.assign(st, JSON.parse(JSON.stringify(initialState)));
    if (wasLost) st.preferred = st.mode = "2d";
    const p = readMapParams(location.search, location.hash);
    stackLevel = history.state?.level || 0;
    const entry = history.state;
    loadSelection(p);
    if (st.selected) returnView = entry?.returnView || null;
    else if (entry?.mapView && entry.atlas === p.toString())
      view.restore(entry.mapView.camera);
    const panel = p.get("panel");
    if (panel === "schedule" && st.tab === "bus") scheduleModal();
    if (panel === "place" && current() && st.tab === "places")
      openVenue(p.get("section") || "");
    const key = mapParameters(
      st,
      current(),
      st.tab === "bus" ? selectedTrip() : null,
    ).toString();
    try {
      history.replaceState({ ...entry, atlas: key, level: stackLevel }, "");
    } catch {}
    syncing = false;
    replaceNext = false;
    previousAddress = location.href;
  }
  listen(window, "popstate", start);
  listen(window, "hashchange", () => {
    if (location.href !== previousAddress) start();
  });
  start();
  function restoreTransitStop() {
    if (timetableStatus !== "ready" || st.tab !== "bus" || st.stopIdx == null)
      return;
    const trip = selectedTrip();
    const validTrip = trip && (!st.rideKey || trip.key === st.rideKey);
    const action =
      validTrip && trip.route[st.stopIdx]
        ? setStop(st.stopIdx, trip)
        : undefined;
    if (action && st.stopIdx != null) return action;
    st.stopIdx = null;
    if (!validTrip) st.rideKey = "";
    // Preserve the schedule dialog, date and the browser's forward stack.
    const url = new URL(location.href);
    const params = readMapParams(url.search, url.hash);
    params.delete("stop");
    if (!validTrip) params.delete("trip");
    if (new URLSearchParams(url.hash.slice(1)).size)
      url.hash = params.toString();
    else url.search = params.toString();
    history.replaceState(
      {
        ...history.state,
        atlas: mapParameters(st, current(), trip).toString(),
      },
      "",
      url,
    );
    return action;
  }
  function refreshTimetable(action = "keep") {
    // A timetable update can resolve the current URL's stop without creating a navigation entry.
    render(action, true, false);
    refreshScheduleModal();
  }
  async function loadTransit(retry = false) {
    if (retry) {
      timetableStatus = "loading";
      refreshTimetable();
    }
    try {
      const timetable = await fetchTimetable(signal);
      if (signal.aborted) return;
      Object.assign(B, timetable);
      timetableStatus = "ready";
    } catch {
      if (signal.aborted) return;
      timetableStatus = "error";
    }
    refreshTimetable(restoreTransitStop());
  }
  void loadTransit();

  return () => {
    view.destroyed = true;
    view.resize.disconnect();
    view.themeObserver?.disconnect();
    cancelAnimationFrame(view.raf);
    cancelAnimationFrame(view.transition);
    clearTimeout(view.wheelTimer);
    view.gpu?.r.dispose();
    view.gpu?.r.forceContextLoss();
  };
}
