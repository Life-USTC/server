import { tileFrame } from "@life-ustc/campus-map";
import { unzlibSync } from "fflate";
import mapDirectory from "../data/directory.json";
import { buildingFloors } from "../floors";
import { calendarGrid } from "./calendarGrid.js";
import { classroomLessons, classroomSchedules } from "./classroom.js";
import { setContent } from "./content.js";
import { catalogue, inScope } from "./discover.js";
import { feederLinks, feederRoute } from "./feeders.js";
import { floorControls } from "./floorControls.js";
import { mapLevel, planLevel, profileLevel } from "./levels.js";
import { Viewer } from "./map.js";
import { findMenus, menus } from "./meal-view.js";
import { mealServices } from "./meals.js";
import {
  networkPanel,
  networkResults,
  railPicker,
  TransitLayer,
  validNetwork,
} from "./network.js";
import {
  applyDirectory,
  cleanDate,
  mapParameters,
  projectDate,
  readMapParams,
} from "./places.js";
import { platformEstimate } from "./platform.js";
import { bindPreview } from "./preview.js";
import { recordLoader } from "./records.js";
import { roomChoice, roomKey } from "./room-code.js";
import {
  availability,
  boardingReferences,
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
import { stories } from "./stories.js";
import { fetchTimetable } from "./transit-loader.js";
import {
  $,
  $$,
  areaOrder,
  attr,
  btn,
  campusFull,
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

export function mountMap(db, history, signal) {
  db.directory = structuredClone(mapDirectory);
  const records = { reading: {} };
  const orgs = {},
    activities = {};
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
    return url(v[1], title || v[0], kind);
  };
  function osm(f) {
    return url(osmUrl(f), "OSM 要素", "source");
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
      return `<div role="status">${note("正在加载校车时刻表…", "BusFront")}</div>`;
    return (
      `<div role="status">${note("校车时刻表加载失败", "TriangleAlert")}</div>` +
      btn("retry-timetable", "", "重试加载校车时刻表", "inline-action")
    );
  }
  function dateBadge() {
    return btn(
      "time",
      "",
      "" + compactDate(st.date) + " · " + st.time + icon("ChevronDown", 13),
      "date-badge",
      "切换查看时间",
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
      ? "日期未收录"
      : examDay(st.date)
        ? "研考期间"
        : d[1] === "summer"
          ? "暑期"
          : d[2] === "holiday"
            ? "节假日"
            : d[2] === "makeup"
              ? "调休上课"
              : "学期中";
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
    if (!setPlace(fid, room)) return;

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
    toast("当前环境无法显示 3D，已切换至平面地图。搜索、教室和校车仍可用。");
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
    (key) => {
      if (st.tab !== "places" || st.query) return;
      st.scope = key;
      if (areaOrder.includes(key)) st.campus = key;
      else if (view.nearRail[key]) st.campus = view.groups[key][0];
      if (st.selected) {
        st.selected = "";
        st.room = "";
        st.floor = "";
        st.filter = "all";
      }
      replaceNext = true;
      render("keep");
    },
    (key) => browse(key),
  );
  view.transit = new TransitLayer(
    $("#mapview"),
    (name) => routeAction("station", name),
    (id) => pick(id),
  );
  view.onRide = (ride) => openTransit(ride.from, ride.to, ride.key);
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
          esc(f.restaurants.map((k) => facets.get(k).name).join("、")) +
          "</span>"
        );
      const mark = view.transitMarks?.get(id);
      if (f.publicStop) return title + "<span>公交站</span>";
      if (f.kind === "stop")
        return "<b>" + esc(mark || shortName[f.campus]) + "</b>";
      const slots = availability(f, st.date, st.time);
      const row = slots.find((r) => r.periods?.length) || slots[0];
      const detail = f.external
        ? esc(f.location)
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
  const priorities = policy.priority;
  function priority(f) {
    if (f.archived) return 0;
    const i = priorities.indexOf(f.id);
    if (i >= 0) return 1000 - i;
    if (f.limit) return 3;
    if (f.kind === "door") return 5;
    if (f.kind === "passage") return 120;
    if (f.kind === "candidate") return 1;
    if (f.kind === "counter") return 172;
    if (f.anonymous && !f.match) return 2;
    if (f.cat === "gate") return f.name.includes("未命名") ? 10 : 180;
    return f.cat === "class"
      ? 200
      : f.cat === "library"
        ? 190
        : f.cat === "food"
          ? 160
          : f.cat === "home"
            ? 28
            : f.cat === "building"
              ? 30
              : 94;
  }
  function describePlace(f) {
    if (f.publicStop) return "公交站";
    if (f.restaurants) return f.restaurants.length + " 个餐厅";
    if (f.archived) return "历史资料 · 位置待核";
    if (f.kind === "counter") return f.location;
    if (f.referenceOnly) return "开放地图编号 · 用途待核实";
    if (f.kind === "road") return "校园道路";
    if (f.kind === "candidate") return "影像候选 · 待核实";
    if (f.kind === "passage")
      return f.gateReported ? "门区方位 · 位置待复核" : "道路交界 · 待核实";
    if (f.kind === "door") return f.limit ? "存在通行限制" : "建筑出入口标记";
    if (f.kind === "gate")
      return f.limit ? "存在通行限制" : "门点 · 未核实通行条件";
    if (f.kind === "stop") return "校车乘车点";
    if (f.kind === "zone" || policy.unlocated[f.id]) return "片区定位";
    if (R[f.id])
      return entries.filter((r) => r.fid === f.id).length + " 间已标注教室";
    return f.match === "reference" ? "名称待复核" : catName(f.cat);
  }
  function featureRow(f, extra = "") {
    const count = feed.tagged(f).length;
    const old = db.directory[f.id].former;
    const sub =
      extra ||
      (f.external
        ? f.location
        : old
          ? "原 " + old
          : [
              shortName[f.campus],
              describePlace(f),
              count ? count + " 篇动态" : "",
            ]
              .filter(Boolean)
              .join(" · "));
    return btn(
      "place",
      f.id,
      placeGlyph(f.cat) +
        '<span class="grow"><strong>' +
        esc(f.name) +
        "</strong><small>" +
        esc(sub) +
        "</small></span>" +
        icon("ChevronRight", 15),
      "result",
      "查看" + f.name,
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
        e.floor +
        " 层" +
        (e.scheduleOnly ? " · 仅课表" : "") +
        "</small></span>" +
        icon("ChevronRight", 15),
      "result",
      "查看教室 " + e.code,
    );
  }
  // A bus stop is a dated service reference. It may be a building or
  // just a description, and can change with the trip's source timetable.
  function datedStops(term) {
    const parts = term.match(
      /^(.*?)(?:校车站点?|班车站点?|校车乘车点|班车乘车点|乘车点|校车|班车)$/,
    );
    if (!parts) return null;
    const sites = Object.keys(schedule.areas);
    const scope = parts[1]
      ? sites.find((k) => [shortName[k], campusFull[k]].includes(parts[1]))
      : "all";
    if (!scope) return null;
    const groups = sites
      .map((k) => ({ k, refs: boardingReferences(B, st.date, k) }))
      .filter((g) => g.refs.length);
    const selected = groups.filter((g) => scope === "all" || g.k === scope);
    const refs = selected.flatMap((g) => g.refs);
    const pins = refs
      .filter((r) => r.fid)
      .map((r) => ({ fid: r.fid, label: facets.get(r.fid).name, board: true }));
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
      '<div class="explore-title"><h2>当日乘车点</h2>' +
      dateBadge() +
      "</div>" +
      '<div class="article-scopes">' +
      select("all", "全部") +
      list.map((k) => select(k, shortName[k])).join("") +
      "</div>";
    const feedback = timetableFeedback();
    if (feedback) return header + feedback;
    if (!B.dates[st.date]) {
      const dates = Object.keys(B.dates).sort();
      return (
        header +
        empty(
          "当前快照无此日期",
          dates.length
            ? `校车日期覆盖 ${dates[0]} 至 ${dates.at(-1)}。请更改日期或查看平台时刻表。`
            : "当前快照没有已公布的日期。",
        )
      );
    }
    if (!refs.length)
      return (
        header + empty("当天时刻表未列该校区", "可切换日期，或查看全部校区。")
      );
    const text = pins.length
      ? "已标出 " +
        pins.length +
        " 处位置参考。校门和楼栋只供辨认方位，乘车前请核对班次与站牌。"
      : "只有文字说明，未标注具体上车位置。";
    return (
      header +
      note(text, "BusFront", "soft") +
      selected
        .map(({ k, refs }) =>
          section(
            campusFull[k],
            refs.map((x) => boardingRow(x)).join(""),
            scope === "all" && refs.some((r) => r.fid)
              ? btn("board-area", k, icon("Scan", 14) + "放大", "inline-action")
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
    '<button id="aed-tool" data-do="aed" aria-label="查看全部 AED" title="查看全部 AED">AED</button>',
  );
  function searchResults(q) {
    if (/^(?:附近\s*)?(?:AED|除颤器|急救设备)$/i.test(q)) {
      const nearest = nearbyAED(all);
      return {
        places: nearest.map((a) => a.f),
        pins: nearest.map(({ f }, i) => ({
          fid: f.id,
          label: [labelOf(f), policy.aed[f.id]].filter(Boolean).join(" · "),
          full: f.name + " " + policy.aed[f.id] + " AED",
          aed: true,
        })),
        matches: [],
        stations: [],
        stories: [],
        menus: [],
        rel: { pins: [], org: [], events: [] },
      };
    }
    q = q
      .replace(/^G(\d+)R([A-Z]\d+)/i, "G$1$2")
      .replace(
        /([一二三四五六七八九])号学科楼/g,
        (_, n) => "一二三四五六七八九".indexOf(n) + 1 + "号学科楼",
      );
    const term = clean(q),
      rel = relationSearch(q);
    const { key, options, ambiguous, prefixes, site, siteName } = roomChoice(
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
    const scoped = areaOrder
      .flatMap((k) =>
        [campusFull[k], shortName[k]].map((name) => [k, clean(name)]),
      )
      .sort((a, b) => b[1].length - a[1].length)
      .find(([, name]) => term.startsWith(name) && term.length > name.length);
    const exactAliases = new Set();
    const candidates = all
      .filter((f) => {
        if (site && f.key === site) return true;
        if (scoped && f.campus !== scoped[0]) return false;
        if (f.kind === "candidate" && !st.layers.candidates) return false;
        const names = [f.name, ...(f.alias || "").split(/\s+/), labelOf(f)].map(
          clean,
        );
        const words = [...names, clean(catName(f.cat))];
        const prefix = [campusFull[f.campus], shortName[f.campus]]
          .map(clean)
          .find((s) => term.startsWith(s));
        const stem = prefix ? term.slice(prefix.length) : term;
        if (names.includes(term) || (prefix && names.includes(stem)))
          exactAliases.add(f.id);
        return words.some((s) => s.includes(stem));
      })
      .sort(
        (a, b) =>
          Number(clean(b.name) === term) - Number(clean(a.name) === term) ||
          Number(!!a.restaurants) - Number(!!b.restaurants) ||
          priority(b) - priority(a),
      );
    const named = candidates.filter((f) => clean(f.name) === term);
    const exactPlaces = named.length
      ? named
      : candidates.filter((f) => exactAliases.has(f.id) && !f.restaurants);
    const places =
      exactPlaces.length && !site && !matches.length ? exactPlaces : candidates;
    const stations = Object.keys(stops).filter((id) =>
      clean(stops[id] + " " + stopName(id) + "校车站 班车站").includes(term),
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
      if (annex) pins.push({ fid: annex.id, label: annex.name });
    } else if (
      places.length > 1 &&
      places.length <= 8 &&
      places.every((f) => f.campus === places[0].campus) &&
      (places === exactPlaces ||
        places.every((f) => clean(f.name).includes(term)))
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
          ? "校外 · " + f.name
          : f.name.includes(shortName[f.campus])
            ? f.name
            : shortName[f.campus] + " · " + f.name,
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
          label: f.name.replace(campusFull[f.campus], shortName[f.campus]),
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
    if (/^(?:附近\s*)?(?:AED|除颤器|急救设备)$/i.test(q)) {
      const rows = nearbyAED(places).map(({ f, meters }, i) =>
        featureRow(
          f,
          shortName[f.campus] +
            (meters < 1
              ? " · 本楼 · "
              : " · 约 " + Math.round(meters) + " 米 · ") +
            (policy.aed[f.id] || "AED"),
        ),
      );
      return section("全部 AED · " + rows.length + " 处场所", rows.join(""));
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
        "AED · " + list.length + " 处场所",
        list
          .map((f) =>
            featureRow(
              f,
              shortName[f.campus] + " · " + (policy.aed[f.id] || "AED"),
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
      '<div class="result-title"><b>全部校区</b><span>' +
      count +
      " 项匹配</span></div>";
    if (!count)
      return (
        transport ||
        title +
          empty(
            "暂时没有匹配",
            "可以试试完整教室编号、楼名、机构或校门名称。",
          ) +
          links([
            source("school", "学校校园地图"),
            source("catalog", "教务处楼层图"),
          ])
      );
    return (
      transport +
      title +
      (ambiguous
        ? note(
            siteName
              ? "其他楼里也有这个室号。" +
                  esc(siteName) +
                  "仅定位到楼栋，请确认完整楼名。"
              : "这个简称对应多个校区，请在地图或列表中选择教室。",
            "Info",
            "soft",
          )
        : siteName
          ? note(
              "已找到" + esc(siteName) + "，目前只定位到楼栋。",
              "MapPin",
              "soft",
            )
          : pins.length && !rel.pins.length
            ? note(
                "地图上已标出 " +
                  pins.length +
                  " 处同类地点，点击名称查看详情。",
                "MapPin",
                "soft",
              )
            : "") +
      (matches.length
        ? section("教室 · " + matches.length, matches.map(roomRow).join(""))
        : "") +
      (places.length
        ? section(
            "地点 · " + places.length,
            places.map((f) => featureRow(f)).join(""),
          )
        : "") +
      relationResults(rel) +
      (menus.length ? mealPanel(areaOrder, menus) : "") +
      (stations.length
        ? section("校车目的地", stations.map((id) => stationRow(+id)).join(""))
        : "") +
      relationResults(rel, true) +
      (stories.length
        ? section(
            "相关动态 · " + stories.length,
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
    const n = stopName(id);
    return btn(
      "bus-at",
      id,
      placeGlyph("bus") +
        '<span class="grow"><strong>' +
        esc(n) +
        "</strong><small>按日期、方向查看班车</small></span>" +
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
        ? btn("place", x.fid, icon("MapPin", 14) + "位置参考", "inline-action")
        : "";
    const matching = rideOptions(B, st.date, a, b).filter(
      (r) => rideStop(r, r.route.indexOf(x.id))[0] === x.label,
    );
    const chosen = nextTrip(matching, st.time) || matching.at(-1);
    const find = btn(
      "boarding",
      JSON.stringify([a, b, chosen?.key || ""]),
      icon("BusFront", 14) +
        (chosen?.depart && chosen.depart < st.time ? "查看早前班次" : "查班车"),
      "inline-action",
    );
    return (
      '<article class="notice-card"><div class="status-line"><strong>' +
      esc(x.label) +
      "</strong>" +
      badge(
        x.fid
          ? facets.get(x.fid)?.kind === "stop"
            ? "校车站"
            : "位置参考"
          : "仅文字",
      ) +
      "</div><p>" +
      esc(x.detail) +
      '</p><div class="notice-actions">' +
      show +
      find +
      (x.source ? source(x.source, "出处") : "") +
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
            ? note("当前日期尚未收录。请切换日期或查校方时刻表。", "BusFront")
            : extra.length
              ? note(
                  "按当日班次显示站台、建筑和门区。只知道校区或文字方位时保留文字说明。",
                  "BusFront",
                )
              : note("当日已发布的班车表没有本站。", "BusFront"));
    const nearby =
      fl === "bus"
        ? []
        : places.filter((f) => fl !== "all" || !f.anonymous || f.match);
    const other = fl === "bus" ? [] : places.filter((f) => !nearby.includes(f));
    return (
      '<div class="explore-title"><h2>' +
      v.name +
      "</h2>" +
      btn("range", "all", icon("Waypoints", 15) + "校区总览", "inline-action") +
      "</div>" +
      '<p class="eyebrow stats">' +
      v.buildings +
      " 个建筑轮廓" +
      (rec ? " · " + rec + " 间教室已标注" : " · 教室标注待补充") +
      "</p>" +
      '<div class="choices' +
      (fl !== "all" ? " chosen-filter" : "") +
      '">' +
      choice +
      "</div>" +
      (fl === "food" ? mealPanel([st.campus]) : "") +
      (fl === "gate"
        ? note(
            "门点仅作方向参考。道路交点、建筑入口与可通行的校门分开标注。",
            "DoorOpen",
          )
        : "") +
      help +
      (extra.length
        ? section(
            "当日乘车点",
            extra.map((x) => boardingRow(x)).join(""),
            dateBadge(),
          )
        : "") +
      (nearby.length
        ? section(
            fl === "all" ? "校内地点" : catName(fl),
            nearby.map((f) => featureRow(f)).join(""),
            '<span class="small-count">' + nearby.length + " 项</span>",
          )
        : !extra.length &&
            fl !== "bus" &&
            !(fl === "food" && mealServices.some((s) => s.campus === st.campus))
          ? empty(
              "本校区暂无这类标注",
              "只表示当前数据没有收录，建议查询校方校园地图。",
            ) + links([source("school", "学校三维地图")])
          : "") +
      (other.length
        ? "<details><summary>未命名建筑 · " +
          other.length +
          "</summary>" +
          other.map((f) => featureRow(f, "开放地图 " + f.id)).join("") +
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
    const name = stopName(from) + " → " + stopName(to);
    return btn(
      "alternative",
      from + "," + to,
      icon("BusFront", 16) +
        "改查 " +
        esc(name) +
        " · " +
        rows.length +
        " 班" +
        (next?.depart ? " · " + next.depart : ""),
      "slim-action alternate",
      "更换乘车点 " + name,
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
    base,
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
        iBtn("close", "", "X", "关闭", "circle-button") +
        '</div><div class="modal-content">' +
        body +
        "</div>",
    );
    if (!$("#modal").open) $("#modal").showModal();
    $("#modal-inner .modal-content").scrollTop = 0;
  }
  function scheduleModal() {
    modal("校车时刻表", busTab());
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
  picker.setAttribute("aria-label", "日期与时间");
  $("#atlas").append(picker);
  let month, anchor;
  const chooser = $("#map-menu");
  const dock = $(".panel-top");
  dock.id = "search-dock";
  $("#shell").append(dock);
  chooser.append($("#tabs"));
  $("#layer-tool").setAttribute("aria-label", "校区、地铁、教室、校车与动态");
  dock.insertAdjacentHTML(
    "beforeend",
    '<button type="button" id="place-filter" aria-label="筛选地点" popovertarget="filter-menu">' +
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
  function applyTime(d, t) {
    if (!cleanDate(d) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) {
      toast("请填写完整日期和时间");
      return;
    }
    st.tripReturn = null;
    st.date = d;
    st.time = t;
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
      "关于地图",
      hint("建筑高度与站点位置供参考。校车虚线仅表示停靠顺序。") +
        links([
          source("osm", "OpenStreetMap"),
          source("school", "校方地图"),
          source("catalog", "教务楼层图"),
        ]) +
        hint("补充建筑数据 © Overture Maps Foundation、Shi 等。") +
        links([source("ov"), source("shi")]),
    );
  }
  const areaGuide = policy.campusSummaries;
  function overviewPanel() {
    if (st.filter !== "all") return directory.catalog();
    const keys = inScope(st.scope);
    const title = "校区总览 · " + keys.length;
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
      ["filter", "class", "教室", "GraduationCap"],
      ["filter", "library", "图书馆", "BookOpen"],
      ["tab", "bus", "校车", "BusFront"],
      ["filter", "food", "餐饮", "Utensils"],
      ["filter", "sport", "运动", "Dumbbell"],
      ["filter", "gate", "校门", "DoorOpen"],
      ["filter", "landmark", "景观", "TreePine"],
      ["filter", "culture", "展馆", "Landmark"],
    ];
    return (
      '<div class="explore-title"><h2>' +
      title +
      "</h2>" +
      btn("map", "fit", icon("Scan", 15) + "重置视角", "inline-action") +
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
        "选择校区",
        list,
        btn(
          "range",
          st.scope === "all" ? "core" : "all",
          icon("Locate", 14) +
            (st.scope === "all" ? "查看相邻四区" : "回到全景"),
          "inline-action",
        ),
      ) +
      section(
        "校外班车目的地",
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
  const slimHead = (t, s, kind = "MapPin", back = "reset-lens") =>
    '<div class="slim-title"><span class="slim-symbol">' +
    icon(kind, 19) +
    "</span><div><h2>" +
    esc(t) +
    "</h2>" +
    (s ? "<p>" + esc(s) + "</p>" : "") +
    "</div>" +
    iBtn(back, "", "X", "清除选择", "slim-close") +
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

  const allEvents = (entries = Object.entries(activities)) =>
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
        ["hosts", "主办"],
        ["runners", "承办"],
        ["units", "组织方"],
      ]) {
        for (const id of e[col] || []) {
          if (!rows.has(id)) rows.set(id, new Set());
          rows.get(id).add(title);
        }
      }
    return [...rows]
      .map(([id, roles]) =>
        quickRow("org", id, "University", orgs[id].name, [...roles].join("、")),
      )
      .join("");
  }
  const orgSpaces = (f) =>
    Object.entries(orgs).flatMap(([id, o]) =>
      (o.spaces || [])
        .filter(([fid]) => fid === f.id)
        .map(([, room, level]) => ({ id, o, room, level })),
    );
  const eventLabel = (e) => (e.online ? "线上活动" : e.label || e.room || "");
  const eventRow = ([id, e]) =>
    quickRow(
      "event",
      id,
      "CalendarDays",
      e.title,
      [
        e.date > st.date ? "即将举行" : null,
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
          "活动室",
        ),
      )
      .join("");
  }
  function relationSearch(q) {
    const term = clean(q);
    const match = (terms) => terms.some((v) => clean(v).includes(term));
    const org = Object.entries(orgs).filter(([, o]) =>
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
      full: facets.get(fid).name + " " + room,
    }));
    return { org, events, pins };
  }
  function relationResults(r, last = false) {
    if (last)
      return r.events.length
        ? section("相关活动", r.events.map(eventRow).join(""))
        : "";
    return r.org.length
      ? section(
          "机构",
          r.org
            .map(([id, o]) =>
              quickRow(
                "org",
                id,
                o.glyph || "University",
                o.name,
                o.roomSummary || "查看相关活动和报道",
              ),
            )
            .join(""),
        )
      : "";
  }
  function openRelation(type, id, initial = false) {
    const path =
      type === "event" && Object.hasOwn(activities, id)
        ? "/catalog/young-events/" + encodeURIComponent(id)
        : type === "org" && Object.hasOwn(orgs, id)
          ? orgs[id].page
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
      : btn("all-classes", "", "全部校区", "inline-action");
    const extra = Array.from(
      new Set(policy.courseRooms.map((a) => a.fid)),
    ).filter((fid) => allSites.includes(facets.get(fid).campus));
    const courses = extra.length
      ? section(
          "仅查课程",
          extra
            .map((fid) =>
              quickRow(
                "course-site",
                fid,
                "CalendarDays",
                facets.get(fid).name,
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
                f.name,
                "",
                entries.filter((r) => r.fid === f.id).length + " 间",
              ),
            )
            .join(""),
        ),
      )
      .join("");
    return (
      '<div class="slim-directory"><div class="slim-subhead"><strong>按教学楼找教室</strong>' +
      reset +
      "</div>" +
      (rows || (!courses ? hint("该校区暂未收录楼层图。") : "")) +
      courses +
      "</div>"
    );
  }
  function stopPlan(r, rows) {
    const title = r
      ? r.route.map((k) => routeLabel(k, r.table)).join(" → ")
      : stopName(st.from) + " → " + stopName(st.to);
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
              esc(o.depart || o.times[0] + " 始发"),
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
                esc(routeLabel(id, r.table)) +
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
          esc(routeLabel(r.route[r.depart ? r.start : 0], r.table)) +
          '发车</h4><div class="mini-rooms">' +
          times +
          "</div>"
        : smallNote(
            !B.dates[st.date]
              ? "当前快照无此日期"
              : rows.length
                ? "今日班次已结束"
                : "当天无直达班车",
          )) +
      (routes ? '<div class="board-routes">' + routes + "</div>" : "") +
      (stop ? chipAction("trip-map", "", "ArrowLeft", "返回线路") : "") +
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
          icon("CalendarDays", 15) + "活动 " + count + icon("ChevronRight", 13),
          style,
          "查看" + (st.room || f.name) + "的活动",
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
            esc(a.name) +
              "<small>" +
              esc((a.location || "").replace(f.name, "")) +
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
      esc(row.title) +
      "</span><strong>" +
      esc(row.periods.map((p) => p.join("–")).join("、")) +
      "</strong>"
    );
  }
  function aedInfo(f) {
    const at = policy.aed[f.id];
    return at == null
      ? ""
      : '<p class="aed-info"><b>AED</b> ' + esc(at || "") + "</p>";
  }
  function venueMarker(f) {
    const title =
      f.kind === "stop"
        ? view.transitMarks?.get(f.id) || f.name
        : st.room
          ? st.room + " · " + f.name
          : f.kind === "zone" && !f.name.includes("片区")
            ? f.name + "（片区）"
            : placeTitle(f);
    const head =
      '<div class="pin-info"><b>' +
      esc(title) +
      "</b>" +
      iBtn("release", "", "X", "取消选择", "pin-close") +
      "</div>" +
      aedInfo(f);
    if (f.kind === "road") return head;
    if (!st.room && (f.kind === "stop" || view.transitMarks?.has(f.id)))
      return (
        head +
        (f.boardingHint ? "<p>" + esc(f.boardingHint) + "</p>" : "") +
        feederLinks(f.id, facets) +
        boardingMenu(f.id) +
        (noticesOf(f.id).length
          ? btn("venue-tab", "notices", "通知", "pin-open")
          : "")
      );
    if (f.dropOnly) return head + feederLinks(f.id, facets);
    if (f.publicStop)
      return (
        head +
        '<div class="pin-row">' +
        (Object.values(schedule.feeders).some((r) => r.stops[0] === f.id)
          ? "地铁接驳车始发站"
          : "公交站") +
        (f.approximate ? " · 位置示意" : "") +
        "</div>" +
        feederLinks(f.id, facets)
      );
    const details =
      eventAction(f, "pin-open") +
      btn(
        "place-details",
        "",
        "详情" + icon("ChevronRight", 13),
        "pin-open",
        "查看" + f.name + "详情",
      );
    if (f.restaurants) {
      const list = f.restaurants
        .map((id) =>
          btn("place", id, esc(facets.get(id).name), "pin-restaurant"),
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
      (f.location ? esc(f.location) : "") +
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
    const title = room || f.name,
      sub = room ? shortName[f.campus] + " · " + f.name : shortName[f.campus];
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
          "查看 " + k + " 层",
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
    const header = slimHead(
      title,
      room && floors.length ? "" : sub,
      "GraduationCap",
      "release",
    );
    return (
      '<div class="class-card">' +
      header +
      aedInfo(f) +
      warning +
      (levels ? '<div class="floor-select">' + levels + "</div>" : "") +
      (room ? "" : '<div class="mini-rooms">' + options + "</div>") +
      eventAction(f) +
      recordsAction() +
      (room
        ? agenda(f)
        : btn("place-details", "", "课程与动态", "class-more")) +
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
    );
    return (
      '<div class="room-agenda">' +
      head +
      `<div class="lesson-items" data-building="${attr(f.id)}" data-date="${attr(st.date)}" data-room="${attr(st.room)}">` +
      lessonItems(f.id, st.date, st.room) +
      "</div></div>"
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
          ? x.periods.map((p) => p.join("–")).join("、")
          : x.state;

        return (
          '<div class="service-period"><div><b>' +
          esc(x.title) +
          "</b><strong>" +
          esc(time) +
          "</strong></div>" +
          "</div>"
        );
      })
      .join("");
    return (
      '<div class="venue-summary"><p>' + esc(at) + "</p>" + schedule + "</div>"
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
    if (related) choices.push(["org", "相关机构", () => related]);
    if (lessons.has(f.id)) choices.push(["courses", "课程", () => agenda(f)]);
    if (events.length)
      choices.push([
        "events",
        "活动",
        () =>
          '<div class="venue-list">' +
          events.map((a) => eventRow(a, null, f.id)).join("") +
          "</div>" +
          section("活动相关组织", activityOrganizations(events)),
      ]);
    if (stories.length)
      choices.push([
        "news",
        "新闻",
        () =>
          '<div class="venue-list">' +
          stories.map((a) => articleRow(a)).join("") +
          "</div>",
      ]);
    if (spaces.length)
      choices.push([
        "spaces",
        f.openSpace ? "场内地点" : "楼内场所",
        () =>
          spaces
            .map((a) =>
              quickRow("place", a.id, catIcon(a.cat), a.name, a.location || ""),
            )
            .join(""),
      ]);
    if (
      !plan ||
      availability(f, st.date, st.time).some((row) => row.periods?.length)
    )
      choices.push(["info", "地点信息", () => venueInfo(f)]);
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
        "通知",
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
        ? '<div class="venue-tabs" role="group" aria-label="地点详情">' +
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
    const subtitle = [room && f.name, room && st.floor && st.floor + " 层"]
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
        slimHead(st.feeder + "接驳线", "", "BusFront", "leave-feeder") +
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
        btn("reset-lens", "", "清除筛选", "inline-action") +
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
            : hint("此范围暂未收录该类地点。")) +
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
        "enlarged-floor",
        "floor",
        "level",
        "layer",
        "close",
        "time",
        "zoom-plan",
        "plan-reset",
        "topic",
        "swap",
        "map-data",
        "model",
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
        modal("浏览校园", panoramic() ? overviewPanel() : explore());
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
          room + " · 活动室",
          infoLine(
            "位置",
            esc(building.name + " · " + (level ? level + " 层 · " : "") + room),
          ) +
            section(
              "关联机构",
              quickRow("org", id, o.glyph || "University", o.name),
            ) +
            (o.contact
              ? links([url(o.contact, "查看活动室地址与联系方式", "source")])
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
    panel.setAttribute("aria-label", b ? "展开地图面板" : "收起地图面板");
    panel.title = panel.getAttribute("aria-label");
    panel.setAttribute("aria-expanded", String(!b));
    setContent(panel, icon(b ? "ChevronDown" : "ChevronUp", 16));
  }

  const { updateCutaway, exportFloor } = floorControls({
    st,
    R,
    view,
    signal,
    current,
  });
  const loader = recordLoader(
    signal,
    ({ reading, relations }) => {
      Object.assign(orgs, relations.organizations);
      Object.assign(activities, relations.events);
      Object.assign(records.reading, reading);
      for (const [id, item] of Object.entries(reading)) {
        if (news.has(id)) continue;
        const article = { ...item, id, places: item.ids, published: item.date };
        news.set(id, article);
        db.news.push(article);
        for (const key of article.places) articleIndex.get(key)?.push(article);
      }
    },
    () => {
      render("keep", true, false);
      const section = document.querySelector("#modal[open] .venue-body")
        ?.dataset.section;
      if (section) openVenue(section);
    },
  );
  function recordsAction() {
    return loader.action
      ? btn("more-records", "", loader.action, "inline-action")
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

    const found =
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
    loader.select(found?.term ?? st.query, [...targets, ...children]);
    const searchingAED = found?.pins[0]?.aed;
    const searchPins = !searchingAED && found?.pins.length ? found.pins : null;
    const pinAreas = new Set(
      searchPins?.map((pin) => facets.get(pin.fid).campus),
    );
    const pinScope =
      found?.board?.scope || (pinAreas.size === 1 ? [...pinAreas][0] : "all");
    syncSearch();

    setContent($("#when"), icon("Clock3", 19));
    $("#when").title = st.date + " " + st.time + " · 北京时间";
    $("#when").setAttribute(
      "aria-label",
      "日期与时间 " + st.date + " " + st.time,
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
        "全校",
        "查看所有校区",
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

    const lens =
      st.tab === "bus"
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
        ["class", "教室", "GraduationCap"],
        ["bus", "校车", "BusFront"],
        ["news", "动态", "NotebookText"],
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
        ? "查看 " + searchPins.length + " 处位置"
        : areaOrder.includes(pinScope)
          ? "仅看校区"
          : timetableStatus === "ready"
            ? "未标站台"
            : "查看校区范围";
      setContent(
        $("#ranges"),
        btn("map", "fit", icon("Scan", 14) + fit, "range chosen") +
          (!found?.board || pinScope === "all"
            ? btn("range", "all", "退出搜索", "range")
            : btn("board-area", "all", "全部乘车点", "range")),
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
    setContent(list, pin ? "" : compactPanel(f, r, rows, found));
    if (st.tripReturn && st.tab === "places" && st.room) {
      list.insertAdjacentHTML(
        "afterbegin",
        btn(
          "return-stop",
          "",
          icon("ChevronLeft", 15) + esc(st.tripReturn.text),
          "inline-action back-ride",
          "返回校车站",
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
      ? "搜索地点、教室"
      : lens === "class"
        ? "输入教室编号或教学楼"
        : "搜地点、教室、活动或车站";
    list.scrollTop = keepScroll ? scroll : 0;
    $("#legendbox").hidden = !(
      st.layers.candidates &&
      C[st.campus].features.some((f) => f.kind === "candidate")
    );
    if (!$("#legendbox").hidden)
      setContent($("#legendbox"), "<i></i>候选轮廓 · 待核实");
    const transitMarks = new Map(
      areaOrder
        .flatMap((k) => boardingReferences(B, st.date, k))
        .filter((x) => x.fid)
        .map((x) => [x.fid, x.label]),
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
                toast("楼层图加载失败");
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
                label: at ? labelOf(f) + " · " + at : labelOf(f),
                full: f.name + " " + (at || "AED"),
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
  function saveFile(content, name, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    $("#atlas").append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1200);
  }
  async function downloadModel(k) {
    if (lite || !areaOrder.includes(k)) return;
    try {
      saveFile(await bytes(k), k + ".glb", "model/gltf-binary");
    } catch {
      if (!signal.aborted) toast("模型下载失败");
    }
  }
  function downloadMap() {
    const packet = {
      date: snapshot,
      description:
        "USTC campus research prototype, not a navigation dataset. Relative heights only.",
      coordinateSystem:
        "campuses: WGS84 [lon,lat] center, local azimuthal equidistant metres [east,north]. district: (lon-117.21)*94648, (lat-31.79)*110883.",
      attribution: [
        "© OpenStreetMap contributors (2026-12-19 via Geofabrik), https://www.openstreetmap.org/copyright",
        "Overture Maps Foundation 2026-12-16.0 additional candidate polygons, Qian Shi et al. (2023), DOI 10.5281/zenodo.8174931, CC BY 4.0. Reprojected and filtered.",
        "Selected heights estimated with Wanben Wu, CNBH-10 m (2020, published 2023), DOI 10.5281/zenodo.7827315, CC BY 4.0. Median aggregated and rounded values. https://creativecommons.org/licenses/by/4.0/",
      ],
      geometryLicence:
        "ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/",
      sourceIndex: S,
      campuses: C,
      district: db.district,
      nearby: db.nearby,
      profiles: db.profiles,
      stories: db.news,
      contained: db.contained,
      mealServices,
      rooms: R,
    };
    saveFile(
      JSON.stringify(packet),
      "campus-map-" + snapshot + ".json",
      "application/json",
    );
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
      case "export-floor":
        exportFloor();
        break;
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
        openFeeder(v, st.selected || st.boarding);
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
        st.floor = st.floor === v ? "" : v;
        st.room = "";
        render("keep", true);
        if (more) openVenue();
        if (st.floor)
          toast(
            (st.mode === "3d" ? "已高亮 " : "楼层参考 · ") +
              v +
              " 层 · 整层示意",
          );
        break;
      }
      case "floor":
        if (planLevel(db, current(), v)) {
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
        st.query = (v === "all" ? "" : shortName[v]) + "校车站";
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
        openTransit(+el.dataset.from, +el.dataset.to, v);
        break;
      case "trip":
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
      case "map-data":
        downloadMap();
        break;
      case "model":
        downloadModel(v);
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
        text: routeLabel(st.to, r.table) + "下车 · " + end,
      };
    }
    if (!/^附近/.test(st.query)) aedOrigin = { point: [view.v.cx, view.v.cy] };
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
    const exactRail = $$(".transport-hits [data-do=station]").find(
      (b) => b.dataset.v === st.query.trim(),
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
        toast("有多个同名地点，请先选择校区和楼栋");
      return;
    }
    if (!x.exact && x.matches.length > 1) {
      toast("匹配到多间教室，请补全代码或从列表选择");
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
        "分享位置",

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
      .then(() => toast("已复制位置链接"), fallback);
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
      toast("此报道尚未核实地点，已回到地图。");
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
    } else if (p.has("place")) toast("没有找到这个地点，已显示校区地图。");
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
    cancelAnimationFrame(view.raf);
    cancelAnimationFrame(view.transition);
    clearTimeout(view.snapTimer);
    view.gpu?.r.dispose();
    view.gpu?.r.forceContextLoss();
  };
}
