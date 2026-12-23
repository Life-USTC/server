import { unzlibSync } from "fflate";
import { journeyLeg } from "./city.js";
import mapDirectory from "./directory.json";
import { catalogue, inScope } from "./discover.js";
import { feederLinks, feederRoute } from "./feeders.js";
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
  placeForStory,
  projectDate,
  readMapParams,
} from "./places.js";
import { platformEstimate } from "./platform.js";
import { bindPreview } from "./preview.js";
import { reportedRooms, roomChoice, roomKey } from "./room-code.js";
import {
  availability,
  boardingReferences,
  campusForStop,
  compactDate,
  datedLabel,
  examDay,
  exhibits,
  isSummer,
  nextTrip,
  niceDate,
  notices,
  rideOptions,
  rideStop,
  routeLabel,
  showPhase,
  stopByCampus,
  stopInfo,
  stopOptions,
  stops,
  upcomingShuttles,
  visibleNotices,
  wd,
  weekText,
  withinSnapshot,
} from "./rules.js";
import schedule from "./services.js";
import { stories } from "./stories.js";
import { tileFrame } from "./tile-frame.js";
import {
  $,
  $$,
  areaOrder,
  attr,
  btn,
  campusFull,
  catColor,
  categories,
  catIcon,
  catName,
  clean,
  esc,
  iBtn,
  icon,
  labelOf,
  linkBlock,
  matchesCategory,
  osmUrl,
  placeGlyph,
  placeTitle,
  shortName,
  snapshot,
  url,
} from "./ui.js";
import policy from "./venue-data.js";
import {
  applyVenues,
  lessonLookup,
  roomChoices,
  venueKind,
} from "./venue-model.js";

export function mountMap(db, records, history, signal) {
  db.directory = structuredClone(mapDirectory);
  const { relations } = records;
  const listen = (node, name, handler) =>
    node.addEventListener(name, handler, { signal });
  function decodeBytes(t) {
    const raw = atob(t),
      buf = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
    return unzlibSync(buf);
  }
  const lite = !db.models;
  const { campuses: C, rooms: R, transit: B, sources: S } = db;
  applyVenues(db, records.reading);
  const base = location.origin;

  const bytes = lite ? null : (k) => decodeBytes(db.models[k]);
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
  let lessons = lessonLookup(byRoom, clean, {});
  let requestedDay;
  async function readLessons(date) {
    requestedDay = date;
    try {
      const response = await fetch(
        "/campus/map/lessons?date=" + encodeURIComponent(date),
        { signal },
      );
      if (!response.ok) throw new Error("Schedule unavailable");
      const rows = await response.json();
      if (signal.aborted || requestedDay !== date) return;
      for (const row of rows)
        row[0] =
          byRoom.get(clean(row[0]))?.code ?? byRoom.get(clean(row[7]))?.code;
      lessons = lessonLookup(byRoom, clean, { [date]: rows });
      if (st.date === date && current()) render("keep", true);
    } catch (error) {
      if (!signal.aborted) console.warn(error);
    }
  }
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
  const noticesOf = (id) => visibleNotices(st.date, st.time, id);
  const current = () => facets.get(st.selected);
  function syncSearch() {
    const x = $("#search");
    if (x.value !== st.query) x.value = st.query;
    $("#clear").hidden = !st.query;
    $("#slash").hidden = !!st.query;
  }
  function resetQuery() {
    clearRelation();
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
  function goNews(id) {
    const v = S[id];
    return v?.[2] ? url(v[2], "平台原文", "source") : "";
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
  function viewMode(mode) {
    return st.preferred;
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
    if (
      !syncing &&
      !st.selected &&
      st.tab === "places" &&
      !st.query &&
      !st.org &&
      !st.event &&
      !st.publisher
    ) {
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
  const feed = stories({
    db,
    st,
    news,
    related: articleIndex,
    facets,
    byRoom,
    section,
    hint,
    badge,
    source,
    links,
    featureRow,
    noticeCard,
    noticesOf,
    notices,
    dateBadge,
    empty,
  });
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
      if (st.tab !== "places" || st.query || st.org || st.event || st.publisher)
        return;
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
    if (!B.dates[st.date])
      return (
        header +
        empty(
          "当前快照无此日期",
          "校车日期覆盖 " +
            Object.keys(B.dates).sort()[0] +
            " 至 " +
            Object.keys(B.dates).sort().at(-1) +
            "。请更改日期或查看平台时刻表。",
        )
      );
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
      rel.sources.length +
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
        : !B.dates[st.date]
          ? note("当前日期尚未收录。请切换日期或查校方时刻表。", "BusFront")
          : extra.length
            ? note(
                "按当日班次显示站台、建筑和门区。只知道校区或文字方位时保留文字说明。",
                "BusFront",
              )
            : note("当日已发布的班车表没有本站。", "BusFront");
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
      (fl === "all" ? feed.featureStory() : "") +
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
  function noticeCard(n, mini = false, detail = false) {
    const i = notices.indexOf(n),
      active = noticesOf(null).includes(n);
    let bound =
      compactDate(n.start.slice(0, 10)) + "–" + compactDate(n.end.slice(0, 10));
    if (n.openEnded) bound = compactDate(n.start.slice(0, 10)) + " 起";
    if (n.windows)
      bound = n.windows
        .map(
          ([a, b]) =>
            compactDate(a.slice(0, 10)) + " " + a.slice(11) + "–" + b.slice(11),
        )
        .join("、");
    const at = st.date + "T" + st.time;
    const state = active
      ? "当时适用"
      : at < n.start
        ? "尚未生效"
        : n.windows && at < n.end
          ? "分时生效"
          : "已结束";
    const status = badge(state, active ? "ok" : "neutral");
    return (
      '<article class="notice-card ' +
      (active ? "active" : "") +
      '"><div class="notice-top">' +
      status +
      "<span>" +
      esc(n.tag) +
      " · " +
      bound +
      "</span></div>" +
      "<h4>" +
      esc(n.label) +
      "</h4>" +
      (!mini || active ? "<p>" + esc(n.body) + "</p>" : "") +
      '<div class="notice-actions">' +
      btn(
        "notice",
        i,
        icon(n.bus ? "BusFront" : "MapPin", 14) +
          (active ? "查看影响" : "回看安排"),
        "inline-action",
      ) +
      (detail
        ? ""
        : btn(
            "notice-detail",
            n.source,
            icon("FileText", 14) + "通知与署名",
            "inline-action",
          )) +
      "</div></article>"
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
  function selectStops(id, target) {
    const options = stopOptions
      .map(
        (k) =>
          '<option value="' +
          k +
          '"' +
          (id === k ? " selected" : "") +
          ">" +
          esc(stopName(k)) +
          "</option>",
      )
      .join("");
    return (
      '<label class="stop-select"><span>' +
      (target === "from" ? "出发" : "到达") +
      '</span><select id="' +
      target +
      '" aria-label="' +
      (target === "from" ? "出发校车站" : "到达校车站") +
      '">' +
      options +
      "</select>" +
      icon("ChevronDown", 15) +
      "</label>"
    );
  }
  function getOptions() {
    return rideOptions(B, st.date, st.from, st.to);
  }
  function selectedTrip(rows = getOptions()) {
    return (
      rows.find((r) => r.key === st.rideKey) || nextTrip(rows, st.time) || null
    );
  }
  function openTransit(a, b, rideKey = "") {
    if (st.tab === "places" && st.selected)
      st.savedPlace = { fid: st.selected, room: st.room };
    st.story = "";
    st.spread = "";
    st.from = +a;
    st.to = +b;
    st.tab = "bus";
    st.mode = st.preferred;
    st.stopIdx = null;
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.rideKey = rideKey;
    st.tripReturn = null;
    resetQuery();
    normalSheet();
    render("reset");
  }
  function travel(f) {
    const ref = boardingReferences(B, st.date, f.campus).find(
      (v) => v.fid === f.id,
    );
    if (!ref && (f.kind === "stop" || f.publicStop)) return pick(f.id);
    const sid = ref?.id || stopByCampus[f.campus];
    if (!sid) return openTransit(st.from, st.to);
    const depart = !!ref || f.kind === "stop";
    const pairs = stopOptions.map((k) => (depart ? [sid, k] : [k, sid]));
    const choices = pairs
      .map(([a, b]) => ({ a, b, rows: rideOptions(B, st.date, a, b) }))
      .filter((v) => v.rows.length);
    const best = choices.sort((a, b) =>
      (nextTrip(a.rows, st.time)?.depart || "99").localeCompare(
        nextTrip(b.rows, st.time)?.depart || "99",
      ),
    )[0];
    openTransit(
      best?.a ?? sid,
      best?.b ?? stopOptions.find((k) => campusForStop[k] !== f.campus),
    );
  }
  const stopName = (id) => datedLabel(B, st.date, id);
  function departuresAt(fid) {
    const results = new Map();
    for (const key of B.patterns[B.dates[st.date]?.[0]] || []) {
      const t = B.trips[key],
        route = B.routes[t.route];
      for (let i = 0; i < route.length - 1; i++) {
        const from = route[i],
          to = route.at(-1);
        if (
          rideStop({ route, table: t.table }, i)[1] !== fid ||
          campusForStop[from] === campusForStop[to]
        )
          continue;
        const depart = t.times[i];
        const rank = depart
          ? (depart >= st.time ? "0" : "1") + depart
          : "2" + (t.times[0] >= st.time ? "0" : "1") + t.times[0];
        const line = route.join("-");
        if (!results.has(line) || results.get(line).rank > rank)
          results.set(line, {
            line,
            from,
            to,
            key,
            depart,
            rank,
            via: route.map((k) => routeLabel(k, t.table)).join(" → "),
          });
      }
    }
    return [...results.values()].sort((a, b) => a.rank.localeCompare(b.rank));
  }
  function boardingMenu(fid) {
    const options = departuresAt(fid);
    const choices = options.map((o) => {
      const time = o.depart
        ? o.depart >= st.time
          ? o.depart
          : "今日已结束"
        : B.trips[o.key].times[0] + " 始发";
      return btn(
        "scheduled-trip",
        o.key,
        "<b>" + esc(o.via) + "</b><span>" + time + "</span>",
        "board-choice",
        "",
        'data-from="' + o.from + '" data-to="' + o.to + '"',
      );
    });
    return (
      '<div class="inside-list destinations">' +
      (choices.join("") ||
        (B.dates[st.date] ? "本站当日无出发班次" : "当天时刻表尚未收录")) +
      "</div>"
    );
  }
  function jumpStop(i) {
    const ride = selectedTrip();
    if (!ride || !ride.route[i]) return;
    const sid = ride.route[i],
      k = campusForStop[sid],
      ref = rideStop(ride, i)[1];
    st.stopIdx = i;
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.filter = "all";
    if (C[k]?.features) {
      st.campus = k;
      st.scope = k;
      st.mode = st.preferred;
      if (ref && facets.has(ref)) setPlace(ref, "", true);
    } else {
      st.mode = st.preferred;
      st.stopIdx = null;
      toast("仅标出园区方位，未收录校内三维建筑。");
    }
    render(ref ? "focus" : "reset");
  }
  function recordedTime(ride, index) {
    if (!ride.times[index] && index === ride.end) {
      const info = platformEstimate(ride);
      if (info) return "约 " + info.value;
    }
    if (!ride.times[index])
      return index === ride.route.length - 1 ? "未列到时" : "途经 · 未列时刻";
    if (index === ride.route.length - 1 && ride.meta.estimated)
      return "约 " + ride.times[index];
    return ride.times[index];
  }
  function tripSource(t) {
    const src = schedule.sources[t.table];
    const sourceUrl = schedule.sourceLinks[t.table] || t.meta.url;
    const q = new URLSearchParams({ from: String(st.from), to: String(st.to) });
    return links([
      url(sourceUrl, "当期时刻表", "source"),
      url(base + "/catalog/bus?" + q, "平台校车页 · 仅带起终点", "source"),
      schedule.adjustments[src]
        ? source(schedule.adjustments[src], "调整通知")
        : "",
    ]);
  }
  function rideBody(ride) {
    const list = ride.route
      .map((id, i) => {
        const name = routeLabel(id, ride.table);
        const on = i === ride.start,
          off = i === ride.end;
        const sel = i === st.stopIdx;
        const label = on
          ? "上车"
          : off
            ? "下车"
            : i > ride.start && i < ride.end
              ? "途经"
              : "";
        return (
          '<li class="ride-node ' +
          (i < ride.start || i > ride.end ? "beyond " : "") +
          (off ? "alight " : "") +
          (sel ? "selected" : "") +
          '">' +
          btn(
            "bus-location",
            i,
            '<span class="station-dot"></span><span class="grow"><strong>' +
              esc(name) +
              "</strong>" +
              (label ? '<span class="node-tag">' + label + "</span>" : "") +
              "</span><time>" +
              recordedTime(ride, i) +
              "</time>" +
              icon("ChevronRight", 13),
            "node-button",
            name + "，查看位置",
          ) +
          "</li>"
        );
      })
      .join("");
    const si = st.stopIdx ?? ride.start,
      ref = rideStop(ride, si);

    const detail = ride.via
      ? '<p class="via">' + icon("Waypoints", 14) + esc(ride.via) + "</p>"
      : "";
    const pickName = ref[1] ? facets.get(ref[1])?.name : null;
    const full = st.stopIdx == null;
    return (
      '<div class="ride-card"><div class="ride-title"><b>' +
      esc(ride.meta.name) +
      "</b>" +
      (ride.added
        ? badge("新增试行", "ok")
        : ride.meta.extra
          ? badge("研考增开", "warn")
          : badge("时刻表")) +
      "</div>" +
      '<ol class="route-stops">' +
      list +
      "</ol>" +
      detail +
      (ride.meta.boarding
        ? '<p class="boarding">' + esc(ride.meta.boarding) + "</p>"
        : "") +
      (ride.arrive === null && !platformEstimate(ride)
        ? note("所选下车站没有公布到达时刻。", "Clock3", "soft")
        : "") +
      '<div class="ride-buttons">' +
      (full
        ? btn(
            "bus-location",
            ride.start,
            icon("MapPin", 16) + "上车点",
            "secondary",
          ) +
          btn(
            "bus-location",
            ride.end,
            icon("MapPin", 16) + "下车点",
            "secondary",
          )
        : pickName
          ? btn(
              "place",
              ref[1],
              "查看地点" + icon("ArrowRight", 15),
              "secondary",
            )
          : "") +
      "</div>" +
      tripSource(ride) +
      "</div>"
    );
  }

  function busTab() {
    const rows = getOptions(),
      r = selectedTrip(rows);
    const estimate = platformEstimate(r);
    const future = rows.filter((x) => x.depart && x.depart >= st.time);
    const untimed = rows.filter((x) => !x.depart),
      past = rows.filter((x) => x.depart && x.depart < st.time);
    const prev = st.savedPlace && facets.get(st.savedPlace.fid);
    const back = prev
      ? btn(
          "saved",
          "",
          icon("ChevronLeft", 15) +
            "返回 " +
            esc(st.savedPlace.room || labelOf(prev)),
          "back-btn",
        )
      : "";
    let header =
      '<div class="explore-title"><h2>校车查询</h2>' +
      dateBadge() +
      "</div>" +
      '<div class="planner">' +
      selectStops(st.from, "from") +
      iBtn("swap", "", "ArrowLeftRight", "交换出发和到达站", "swap") +
      selectStops(st.to, "to") +
      "</div>" +
      '<div class="ride-summary"><span>' +
      esc(dateType()) +
      " · " +
      weekText(st.date) +
      "</span><span>" +
      (B.dates[st.date]
        ? "同车可达 " + rows.length + " 班"
        : "当前快照未覆盖") +
      "</span></div>";
    const boardLink = btn(
      "board-area",
      "all",
      icon("MapPinned", 15) + "按校区看当日乘车点" + icon("ChevronRight", 15),
      "plain-link journey-link",
    );
    if (back) header += '<div class="return-line">' + back + "</div>";
    if (!rows.length) {
      const noDate = !B.dates[st.date],
        same = campusForStop[st.from] === campusForStop[st.to];
      const h = noDate
        ? "当前快照无此日期"
        : same
          ? "请选择不同校区"
          : "所选方向未列直达班车";
      return (
        header +
        empty(
          h,
          noDate ? "暂时没有这天的数据。" : same ? "请选择不同的校区。" : "",
        ) +
        alternate() +
        boardLink
      );
    }
    const chip = (x) =>
      btn(
        "trip",
        x.key,
        esc(x.depart || "途经") +
          (x.meta.extra ? "<sup>加</sup>" : x.added ? "<sup>新</sup>" : ""),
        "time-chip" + (r?.key === x.key ? " on" : ""),
        "选择 " + (x.depart || "未列时刻") + " 班车",
      );
    const from = r
      ? r.depart
        ? r.depart < st.time
          ? "已过表列发车时刻"
          : "该站发车"
        : "本站未列时刻"
      : "";
    const info = r
      ? '<div class="trip-highlight"><div><small>' +
        from +
        "</small><b>" +
        (r.depart || "途经") +
        "</b></div><span>" +
        icon("ArrowRight", 21) +
        "</span><div><small>" +
        (r.arrive
          ? r.meta.estimated && r.end === r.route.length - 1
            ? "预计到达"
            : "表列时刻"
          : estimate
            ? "平台估算到达"
            : "到达时刻") +
        '</small><b class="' +
        (!r.arrive && !estimate ? "unknown-time" : "") +
        '">' +
        (r.arrive || (estimate ? "约 " + esc(estimate.value) : "未公布")) +
        "</b></div></div>"
      : "";
    const timeList = future.length
      ? '<div class="times">' + future.map(chip).join("") + "</div>"
      : !untimed.length
        ? note("所选时刻后没有表列发车，可展开当天早些时候的班次。", "Clock3")
        : "";
    const unknown = untimed.length
      ? '<p class="description">有 ' +
        untimed.length +
        ' 班途经此站，表中未列本站时刻。下方按始发站发车时间排列。</p><div class="times">' +
        untimed
          .map((t) =>
            btn(
              "trip",
              t.key,
              esc(t.times[0]) + " 始发",
              "time-chip unknown" + (r?.key === t.key ? " on" : ""),
            ),
          )
          .join("") +
        "</div>"
      : "";
    const ended = past.length
      ? '<details class="past" ' +
        (r?.depart && r.depart < st.time ? "open" : "") +
        "><summary>早于所选时刻的 " +
        past.length +
        ' 班</summary><div class="times">' +
        past.map(chip).join("") +
        "</div></details>"
      : "";
    const tools = r
      ? '<div class="trip-tools">' +
        btn(
          "bus-location",
          r.start,
          icon("MapPin", 15) + "上车点",
          "inline-action",
        ) +
        btn(
          "bus-location",
          r.end,
          icon("MapPin", 15) + "下车点",
          "inline-action",
        ) +
        btn("share", "", icon("ArrowUpRight", 15) + "分享", "inline-action") +
        "</div>"
      : "";
    const estimateNote = estimate
      ? '<div class="estimate">' +
        icon("Clock3", 14) +
        "<p>校方未列本站到时，平台按班次估算。</p></div>"
      : "";
    const stop = r && st.stopIdx != null ? rideStop(r, st.stopIdx) : null;
    const areaOnly =
      r && !stopInfo(r.route[r.start], r.table)[1]
        ? stopInfo(r.route[r.start], r.table)
        : null;
    const brief = stop
      ? '<div class="geo-stop-hint">' +
        icon("MapPin", 15) +
        "<span>" +
        esc(stop[2]) +
        "</span></div>"
      : areaOnly
        ? '<div class="geo-stop-hint">' +
          icon("MapPin", 15) +
          "<span>" +
          esc(areaOnly[2]) +
          "</span></div>"
        : "";

    const signing = r && schedule.signatures[r.table];
    const dated = signing
      ? btn(
          "notice-detail",
          signing,
          icon("FileText", 15) +
            "当期通知与署名单位" +
            icon("ChevronRight", 15),
          "plain-link journey-link",
        )
      : "";
    return (
      header +
      info +
      brief +
      estimateNote +
      tools +
      section(
        "选择发车时间",
        timeList + unknown + ended,
        '<span class="small-count">' + future.length + " 班在此后</span>",
        "time-section",
      ) +
      (r ? rideBody(r) : "") +
      dated +
      boardLink +
      hint("此处为时刻表快照，不显示车辆实时位置。站序连线仅供了解行程。")
    );
  }

  function modal(title, body) {
    $("#modal-inner").innerHTML =
      '<div class="modal-head"><h2 id="modal-title">' +
      esc(title) +
      "</h2>" +
      iBtn("close", "", "X", "关闭", "circle-button") +
      '</div><div class="modal-content">' +
      body +
      "</div>";
    if (!$("#modal").open) $("#modal").showModal();
    $("#modal-inner .modal-content").scrollTop = 0;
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
  const iso = (d) => d.toISOString().slice(0, 10);
  function paintMonth() {
    const today = projectDate(new Date())[0],
      first = new Date(month + "-01T00:00:00Z");
    const start = (first.getUTCDay() + 6) % 7;
    const count = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
    ).getUTCDate();
    const days = Array.from({ length: count }, (_, i) => {
      const key = month + "-" + String(i + 1).padStart(2, "0");
      return btn(
        "pick-day",
        key,
        String(i + 1),
        "cell" + (key === today ? " today" : ""),
        key + " " + weekText(key),
        'aria-pressed="' + (key === st.date) + '"',
      );
    }).join("");
    const times = Array.from({ length: 8 }, (_, i) => {
      const t = String(i * 3).padStart(2, "0") + ":00";
      return btn(
        "pick-hour",
        t,
        t,
        "",
        t,
        'aria-pressed="' + (t === st.time) + '"',
      );
    }).join("");
    picker.innerHTML =
      '<div class="month-title">' +
      btn("month", "-1", icon("ChevronLeft", 18), "", "上个月") +
      "<b>" +
      month.slice(0, 4) +
      " 年 " +
      Number(month.slice(-2)) +
      " 月</b>" +
      btn("month", "1", icon("ChevronRight", 18), "", "下个月") +
      btn("now", "", "现在", "now") +
      '</div><div class="month-board" data-slot="month-grid">' +
      [..."一二三四五六日"].map((d) => "<span>" + d + "</span>").join("") +
      "<i></i>".repeat(start) +
      days +
      '</div><div class="time-title">北京时间 <b>' +
      compactDate(st.date) +
      " " +
      weekText(st.date) +
      " · " +
      st.time +
      '</b></div><div class="quick-hours">' +
      times +
      "</div>";
  }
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
    paintMonth();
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
      feed.featureStory() +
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
  const {
    announcements: letters,
    organizations: orgs,
    channels,
    articles: postings,
    events: activities,
    posts,
  } = relations;
  const chipAction = (a, v, ic, t, primary = false) =>
    btn(
      a,
      v,
      icon(ic, 15) + esc(t),
      "slim-action" + (primary ? " emphasis" : ""),
    );
  const slimActions = (...buttons) =>
    '<div class="slim-actions">' + buttons.filter(Boolean).join("") + "</div>";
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
  const storedPosting = (a) =>
    postings[a.id]?.revision === a.revision ? postings[a.id] : null;
  const roleNames = (rel, k) =>
    (rel?.[k] || [])
      .map((id) => btn("org", id, esc(orgs[id].name), "org-link"))
      .join("、");
  const sourceLink = (id) =>
    channels[id]
      ? btn(
          "publisher",
          id,
          esc(channels[id].name) +
            "<span>" +
            esc(channels[id].type) +
            "</span>",
          "org-link source-link",
        )
      : "";
  const orgLetters = (id, col = "signatures") =>
    Object.entries(letters)
      .filter(
        ([, v]) =>
          v.date <= st.date &&
          (col === "signatures" ? v.signatures.includes(id) : v.source === id),
      )
      .sort((a, b) => b[1].date.localeCompare(a[1].date));
  const noticeRow = ([k, v]) =>
    quickRow(
      "notice-detail",
      k,
      "FileText",
      v.title,
      v.date + " · " + channels[v.source].name,
    );
  function letterInfo(id) {
    const v = letters[id];
    if (!v) return "";
    return (
      '<div class="relation-list letter-roles">' +
      infoLine("署名单位", roleNames(v, "signatures")) +
      infoLine("发布渠道", sourceLink(v.source)) +
      "</div>"
    );
  }
  function letterModal(id) {
    if (letters[id]?.pid) {
      location.assign("/news/" + letters[id].pid);
      return;
    }
    const target = S[id]?.[2] || S[id]?.[1];
    if (target) location.assign(target);
  }
  function roleLines(rel) {
    if (!rel) return "";
    const both =
      rel.hosts?.length &&
      rel.runners?.length === rel.hosts.length &&
      rel.hosts.every((k) => rel.runners.includes(k));
    return (
      '<div class="relation-list">' +
      infoLine(both ? "主承办" : "主办", roleNames(rel, "hosts")) +
      (!both ? infoLine("承办", roleNames(rel, "runners")) : "") +
      infoLine("组织方", roleNames(rel, "units")) +
      infoLine("相关机构", roleNames(rel, "about")) +
      infoLine("署名", roleNames(rel, "signatures")) +
      (rel.source ? infoLine("发布", sourceLink(rel.source)) : "") +
      "</div>"
    );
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
  const orgEvents = (id) =>
    allEvents().filter(
      ([, e]) =>
        e.runners.includes(id) || e.hosts.includes(id) || e.units?.includes(id),
    );
  const orgStories = (id) =>
    db.news.filter(
      (a) =>
        a.published <= st.date &&
        ["hosts", "runners", "about"].some((k) =>
          storedPosting(a)?.[k]?.includes(id),
        ),
    );
  const channelStories = (id) => {
    const reading = records.reading;
    return [
      ...Object.entries(reading)
        .filter(([, a]) => a.sourceId === id && a.date <= st.date)
        .map(([key, a]) => ({ ...a, id: key, published: a.date })),
      ...db.news.filter(
        (a) =>
          !reading[a.id] &&
          a.published <= st.date &&
          storedPosting(a)?.source === id,
      ),
    ];
  };
  function activitySites(id) {
    const sites = new Map();
    for (const [uid, e] of orgEvents(id)) {
      if (e.online) continue;
      for (const fid of e.ids || []) {
        if (!facets.has(fid)) continue;
        const codes = (e.rooms || []).filter(
          (c) => byRoom.get(clean(c))?.fid === fid,
        );
        for (const code of codes.length ? codes : [""]) {
          const key = JSON.stringify([fid, code]);
          if (!sites.has(key)) sites.set(key, { fid, code, count: 0 });
          sites.get(key).count++;
        }
      }
    }
    return [...sites.values()].sort((a, b) => b.count - a.count);
  }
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
  const hostRole = (rel, id) =>
    rel.hosts?.includes(id)
      ? "主办"
      : rel.runners?.includes(id)
        ? "承办"
        : rel.units?.includes(id)
          ? "组织方"
          : "相关机构";
  const eventRoom = (e) => (e.room ? byRoom.get(clean(e.room)) : null);
  const eventLabel = (e) => (e.online ? "线上活动" : e.label || e.room || "");
  const eventRow = ([id, e], org, at = "") =>
    quickRow(
      "event",
      id,
      "CalendarDays",
      e.title,
      [
        e.date > st.date ? "即将举行" : null,
        e.date,
        org && hostRole(e, org),
        eventLabel(e),
      ]
        .filter(Boolean)
        .join(" · "),
    );
  const articleRow = (a, org) =>
    quickRow(
      "story-all",
      a.id,
      "NotebookText",
      a.title,
      (org ? hostRole(storedPosting(a), org) + " · " : "") +
        a.published +
        " · " +
        a.source,
    );
  const clearRelation = () => {
    st.org = "";
    st.event = "";
    st.publisher = "";
  };
  const officeRefs = (f) =>
    Object.entries(orgs).filter(([id, o]) => o.mapRefs?.includes(f.id));
  const orgAt = (f) =>
    officeRefs(f)
      .map(([id, o]) =>
        quickRow("org", id, "University", o.name, "", "机构与动态"),
      )
      .join("");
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
    const sources = Object.entries(channels).filter(([, c]) => match([c.name]));
    const indexed = org.find(
      ([, o]) => o.spaces && match([o.name, ...o.also]) && term.length >= 3,
    );
    const spaces = indexed?.[1].spaces || [];
    const pins = spaces.map(([fid, room]) => ({
      fid,
      label: shortName[facets.get(fid).campus] + " · " + room,
      full: facets.get(fid).name + " " + room,
    }));
    return { org, events, sources, pins };
  }
  function relationResults(r, last = false) {
    if (last)
      return (
        (r.events.length
          ? section("相关活动", r.events.map((e) => eventRow(e)).join(""))
          : "") +
        (r.sources.length
          ? section(
              "发布来源",
              r.sources
                .map(([key, c]) =>
                  quickRow("publisher", key, "Globe2", c.name, c.type),
                )
                .join(""),
            )
          : "")
      );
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
    const obj = { org: orgs, event: activities, publisher: channels }[type];
    if (!Object.hasOwn(obj, id)) return false;
    if (type === "event" || type === "publisher" || orgs[id]?.page) {
      const path =
        type === "event"
          ? "/catalog/young-events/" + encodeURIComponent(id)
          : type === "publisher"
            ? base + "/news?source=" + encodeURIComponent(id)
            : orgs[id].page;
      if (initial) location.replace(path);
      else location.assign(path);
      return true;
    }
    closeModal();
    resetQuery();
    normalSheet();
    Object.assign(st, {
      tab: "places",
      selected: "",
      room: "",
      floor: "",
      story: "",
      spread: "",
      scope: "all",
      stopIdx: null,
      mode: st.preferred,
    });
    const loc =
      type === "event" &&
      (eventRoom(activities[id]) ||
        (activities[id].venue ? { fid: activities[id].venue } : null));
    if (loc) setPlace(loc.fid, loc.code);
    st[type] = id;
    render(loc ? (initial ? "initial" : "focus") : "reset");
    return true;
  }
  function orgActions(id) {
    const o = orgs[id],
      activitiesHere = orgEvents(id),
      storiesHere = orgStories(id);
    const count =
      activitiesHere.length + storiesHere.length + orgLetters(id).length;
    return slimActions(
      count &&
        chipAction(
          "org-activity",
          id,
          "CalendarDays",
          (o.spaces ? "相关活动 " : "活动与动态 ") + count,
          true,
        ),
      activitySites(id).length &&
        chipAction("org-locations", id, "MapPin", "活动地点"),
      (o.channels?.length || o.organizer) &&
        chipAction(
          "org-sources",
          id,
          "Globe2",
          o.channels?.length ? "发布渠道" : "主办方资料",
        ),
    );
  }
  function orgPanel(id) {
    const o = orgs[id],
      spaces = o.spaces || [];
    const storiesHere = orgStories(id),
      events = orgEvents(id);
    const refs = o.mapRefs || [],
      docs = orgLetters(id);
    const examples =
      spaces.length || refs.length
        ? ""
        : docs.length
          ? docs.slice(0, 2).map(noticeRow).join("")
          : events.length
            ? events
                .slice(0, 2)
                .map((e) => eventRow(e, id))
                .join("")
            : storiesHere
                .slice(0, 2)
                .map((a) => articleRow(a, id))
                .join("");
    return (
      slimHead(
        o.name,
        o.spaces ? [o.short, "活动室"].filter(Boolean).join(" · ") : "校园机构",
        o.glyph || "University",
      ) +
      spaces
        .map(([fid, room]) =>
          quickRow("org-space", fid, "MapPin", facets.get(fid).name, room),
        )
        .join("") +
      refs
        .map((fid) =>
          quickRow(
            "place",
            fid,
            "MapPin",
            facets.get(fid).name,
            "",
            o.mapRole || "位置",
          ),
        )
        .join("") +
      examples +
      (!spaces.length && !examples && !refs.length
        ? hint("所选日期前暂无已核实的相关报道。")
        : "") +
      orgActions(id) +
      (o.contact
        ? '<div class="proof-line">' +
          url(o.contact, "活动室地址由协会公布", "source") +
          "</div>"
        : "")
    );
  }
  function orgActivity(id) {
    const e = orgEvents(id),
      a = orgStories(id),
      o = orgs[id];
    const docs = orgLetters(id);
    modal(
      o.name,
      (e.length
        ? section("相关活动", e.map((x) => eventRow(x, id)).join(""))
        : "") +
        (a.length
          ? section("相关报道", a.map((x) => articleRow(x, id)).join(""))
          : "") +
        (docs.length ? section("署名通知", docs.map(noticeRow).join("")) : "") +
        (o.organizer
          ? links([
              url(
                base +
                  "/catalog/young-organizers/" +
                  encodeURIComponent(o.organizer),
                "平台活动记录",
                "source",
              ),
            ])
          : ""),
    );
  }
  function orgSources(id) {
    const o = orgs[id];
    const sources = (o.channels || [])
      .map((key) =>
        quickRow(
          "publisher",
          key,
          "Globe2",
          channels[key].name,
          channels[key].type,
        ),
      )
      .join("");
    modal(
      o.name,
      (sources ? section("发布渠道", sources) : "") +
        links([
          o.website && url(o.website, "协会主页", "source"),
          o.contact && url(o.contact, "活动室与联系信息", "source"),
          o.organizer &&
            url(
              base +
                "/catalog/young-organizers/" +
                encodeURIComponent(o.organizer),
              "平台活动记录",
              "source",
            ),
        ]) +
        (o.school ? hint("第二课堂 · " + (o.schoolName || o.name)) : ""),
    );
  }
  function publisherPanel(id, full = false) {
    const source = channels[id],
      items = channelStories(id);
    const recent = posts.filter(
      (p) =>
        !items.some((a) => a.id === p.id) &&
        p.source === id &&
        p.date <= st.date,
    );
    const all = [
      ...items.map((a) => [a.published, articleRow(a)]),
      ...orgLetters(id, "source")
        .filter(([, v]) => !items.some((a) => a.id === v.pid))
        .map((p) => [p[1].date, noticeRow(p)]),
      ...recent.map((p) => [
        p.date,
        url(base + "/news/" + p.id, p.title + " · " + p.date, "publisher-item"),
      ]),
    ]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map((item) => item[1]);
    const parent = Object.entries(orgs).find(([, o]) =>
      o.channels?.includes(id),
    );
    const body =
      (!all.length
        ? hint("所选日期前暂无已收录的文章。")
        : (full ? all : all.slice(0, 2)).join("")) +
      links([
        url(
          base + "/news?source=" + encodeURIComponent(id),
          "平台来源页",
          "source",
        ),
      ]);
    return (
      (full
        ? ""
        : slimHead(source.name, "发布来源 · " + source.type, "Globe2")) +
      (parent
        ? infoLine(
            "机构",
            btn("org", parent[0], esc(parent[1].name), "org-link"),
          )
        : "") +
      body +
      (!full && all.length > 2
        ? slimActions(
            chipAction(
              "all-publications",
              id,
              "NotebookText",
              "已收录文章 " + all.length,
            ),
          )
        : "")
    );
  }
  function eventPanel(id) {
    const e = activities[id],
      r = eventRoom(e),
      f = facets.get(r?.fid || e.venue);
    const where = e.venue
      ? quickRow("place", e.venue, "MapPin", e.label || f.name, e.hours || "")
      : r
        ? quickRow(
            "room",
            e.room,
            "GraduationCap",
            shortName[r.campus] + " · " + f.name,
            e.room + " · " + r.floor + " 层",
            e.archived && !e.report ? "登记地点" : "楼层图",
          )
        : smallNote(
            e.online ? "标为线上活动，未标注线下地点。" : "活动记录未列地点。",
          );
    return (
      slimHead(
        e.title,
        e.date + " · " + (e.archived ? "历史归档" : "第二课堂"),
        "CalendarDays",
      ) +
      where +
      roleLines(e) +
      links([
        url(
          base + "/catalog/young-events/" + encodeURIComponent(id),
          "活动记录",
          "source",
        ),
        e.report && url(e.report, "协会现场报道", "source"),
      ]) +
      (e.date > st.date ? smallNote("活动尚未开始，安排以活动记录为准。") : "")
    );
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
      slimHead(title, "", "BusFront") +
      (r
        ? '<div class="inside-list">' +
          stations +
          "</div><h4>" +
          esc(routeLabel(r.route[r.depart ? r.start : 0], r.table)) +
          '发车</h4><div class="mini-rooms">' +
          times +
          "</div>"
        : smallNote(rows.length ? "今日班次已结束" : "当天无直达班车")) +
      (routes ? '<div class="board-routes">' + routes + "</div>" : "") +
      (stop ? chipAction("trip-map", "", "ArrowLeft", "返回线路") : "") +
      (!rows.length ? alternate() : "")
    );
  }
  function slimArticle(a, f) {
    const rel = storedPosting(a),
      venues = rel?.venues || {};
    const sub = rel?.date
      ? "活动日期 " + rel.date
      : rel?.notice
        ? a.published + " · 通知"
        : a.published + " · " + a.kind;
    const rows = a.places
      .slice(0, 3)
      .map((fid) => {
        const place = facets.get(fid),
          room = a.rooms.find((c) => byRoom.get(clean(c))?.fid === fid);
        const name =
          venues[fid] ||
          (room ? shortName[place.campus] + " · " + room : labelOf(place));
        const info = room
          ? "楼层图"
          : a.at?.[fid] && !venues[fid]
            ? a.at[fid].replace(
                new RegExp(
                  "^" + name.replace(/[.*+?^$()|[\]\\]/g, "\\$&") + " *·? *",
                ),
                "",
              )
            : "";
        return quickRow(
          room ? "room" : "place",
          room || fid,
          room ? "GraduationCap" : "MapPin",
          name,
          "",
          info,
        );
      })
      .join("");
    return (
      slimHead(a.title, sub, rel?.notice ? "FileText" : "NotebookText") +
      rows +
      (a.places.length > 3
        ? btn(
            "story-details",
            "",
            esc("查看全部 " + a.places.length + " 处地点") +
              icon("ChevronRight", 15),
            "inline-action",
          )
        : "") +
      roleLines(rel) +
      slimActions(
        rel?.notice
          ? chipAction(
              "notice-detail",
              rel.notice,
              "FileText",
              "通知与安排",
              true,
            )
          : chipAction("story-details", "", "BookOpen", "报道详情", true),
        a.places.length > 1 && !st.spread
          ? chipAction("story-spread", "all", "Map", "同图查看")
          : chipAction("share", "", "SquareArrowOutUpRight", "分享"),
      )
    );
  }
  // A venue can have many independent services. Only the selected service's
  // own hours may be shown. A registration or a course is never an opening time.
  function eventsAt(f) {
    const index = records.youngEventIndex;
    if (!index)
      return allEvents().filter(
        ([, e]) =>
          !e.online &&
          e.ids?.includes(f.id) &&
          (!st.room || e.rooms?.includes(st.room)),
      );
    const ids = st.room ? index.rooms[st.room] : index.places[f.id];
    return allEvents((ids || []).map((id) => [id, activities[id]]));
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
  function classCard(f) {
    const room = st.room,
      { floors, current: floor, codes } = roomChoices(R, f.id, st.floor, room);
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
    const header = slimHead(title, room ? "" : sub, "GraduationCap", "release");
    return (
      '<div class="class-card">' +
      header +
      aedInfo(f) +
      warning +
      '<div class="floor-select">' +
      levels +
      "</div>" +
      (room ? "" : '<div class="mini-rooms">' + options + "</div>") +
      eventAction(f) +
      (room
        ? agenda(f)
        : btn("place-details", "", "课程与动态", "class-more")) +
      "</div>"
    );
  }
  function agenda(f) {
    const sessions = lessons.at(st.date, f.id, st.room);
    const head = btn(
      "time",
      "",
      icon("CalendarDays", 14) + niceDate(st.date) + " " + weekText(st.date),
      "inline-action",
    );
    const items = (sessions || [])
      .map(
        ({ start, end, title, room, section, jwId }) =>
          '<div class="lesson-entry"><div class="lesson-time"><b>' +
          esc(start) +
          "</b><span>" +
          esc(end) +
          '</span></div><div class="lesson-title">' +
          url(
            base + "/catalog/sections/" + encodeURIComponent(jwId),
            title,
            "lesson-link",
          ) +
          "<small>" +
          esc(section) +
          "</small></div>" +
          (st.room
            ? ""
            : btn(
                R[f.id] ? "room" : "course-room",
                room,
                esc(room) + icon("ChevronRight", 13),
                "lesson-room",
                "选中教室 " + room,
              )) +
          "</div>",
      )
      .join("");
    return (
      '<div class="room-agenda">' +
      head +
      (items ||
        "<p>" +
          (sessions === null ? "当天课表未收录" : "当天无已公布课程") +
          "</p>") +
      "</div>"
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
    const related = room ? "" : placedSpaces(f) + orgAt(f);
    if (related) choices.push(["org", "相关机构", () => related]);
    if (plan || lessons.has(f.id))
      choices.push(["courses", "课程", () => agenda(f)]);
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
    const preferred = plan ? "courses" : "info";
    choices.sort(
      (a, b) => Number(b[0] === preferred) - Number(a[0] === preferred),
    );
    const active =
      choices.find(([k]) => k === (key || (plan ? "courses" : "info"))) ||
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
    if (st.org) return orgPanel(st.org);
    if (st.event) return eventPanel(st.event);
    if (st.publisher) return publisherPanel(st.publisher);
    if (st.tab === "news")
      return st.story && news.has(st.story) && f
        ? slimArticle(news.get(st.story), f)
        : feed.displayFeed();
    if (st.tab === "bus") return stopPlan(r, rows);
    if (st.query) return results(st.query, found);
    if (f && venueKind(R, f) === "classroom") return classCard(f);
    if (st.filter === "class") return buildingList();
    if (st.filter !== "all") {
      if (st.filter === "bus")
        return panoramic() ? directory.catalog() : explore();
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
      clearRelation();
      selectTab(key);
      return;
    }
    const scope = st.scope,
      cls = key === "class";
    const keepLocal =
      areaOrder.includes(scope) &&
      !st.event &&
      !st.org &&
      !st.publisher &&
      st.tab !== "bus";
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
        "lesson-day",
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
      case "lesson-day":
        if (lessons.dates.includes(v)) {
          st.date = v;
          render("keep");
          openVenue("courses");
          $("#modal [data-do=lesson-day][aria-pressed=true]")?.focus({
            preventScroll: true,
          });
        }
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
      case "org-space":
        pick(v);
        break;
      case "org-activity":
        orgActivity(v);
        break;
      case "org-locations":
        modal(
          "活动地点 · " + orgs[v].name,
          activitySites(v)
            .map(({ fid, code, count }) => {
              const f = facets.get(fid);
              return quickRow(
                code ? "room" : "place",
                code || fid,
                "MapPin",
                [f.name, code].filter(Boolean).join(" · "),
                shortName[f.campus] + " · " + count + " 场活动",
              );
            })
            .join(""),
        );
        break;
      case "org-sources":
        orgSources(v);
        break;
      case "all-publications":
        modal(channels[v].name, publisherPanel(v, true));
        break;
      case "story-all":
        openStory(v);
        break;
      case "story-details": {
        const s = news.get(st.story);
        modal(
          "报道与地点",
          roleLines(storedPosting(s)) + feed.newsroom(s, current()),
        );
        break;
      }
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
        modal("校车时刻表", busTab());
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
    panel.innerHTML = icon(b ? "ChevronDown" : "ChevronUp", 16);
  }

  function updateCutaway(f) {
    const level = st.floor,
      plan = R[f?.id]?.floors?.[level],
      old = $("#floor-view:not(.restore-roof)");
    if (
      !plan ||
      st.tab !== "places" ||
      st.story ||
      st.query ||
      (st.room && !plan.rooms[st.room])
    ) {
      if (old) {
        old.inert = true;
        old.classList.add("restore-roof");
        old
          .animate(
            [{ opacity: 1 }, { opacity: 0, transform: "translateY(-28px)" }],
            {
              duration: matchMedia("(prefers-reduced-motion: reduce)").matches
                ? 0
                : 230,
            },
          )
          .finished.then(() => old.remove());
      }
      return;
    }
    const key = [f.id, level, st.room].join("/");
    if (old?.dataset.key === key) return;
    $("#floor-view.restore-roof")?.remove();
    const root = document.createElement("section");
    root.id = "floor-view";
    root.className = "float-panel";
    root.dataset.key = key;
    root.dataset.level = level;
    const floors = Object.keys(R[f.id].floors).sort(
      (a, b) => Number(b) - Number(a),
    );
    root.innerHTML =
      "<header><strong>" +
      esc(st.room || f.name) +
      " · " +
      esc(level) +
      "F</strong>" +
      iBtn("export-floor", "", "FileDown", "保存楼层定位图", "circle-button") +
      iBtn("floor-close", "", "X", "返回建筑", "circle-button") +
      "</header>" +
      '<nav aria-label="切换楼层">' +
      floors
        .map((k) =>
          btn(
            "floor",
            k,
            k + "F",
            "floor-button" + (level === k ? " on" : ""),
            "查看 " + k + " 层",
            'aria-pressed="' + (level === k) + '"',
          ),
        )
        .join("") +
      "</nav>";
    root.classList.add("map-floors");
    if (old) old.replaceWith(root);
    else $("#mapview").append(root);
  }
  async function exportFloor() {
    if (view.deck) {
      while (
        !signal.aborted &&
        view.deck &&
        (view.gpu?.transitioning || view.destination)
      )
        await new Promise(requestAnimationFrame);
      if (signal.aborted || !view.deck) return;
      const canvas = document.createElement("canvas"),
        v = view.v;
      canvas.width = v.w * 2;
      canvas.height = v.h * 2;
      const c = canvas.getContext("2d");
      c.scale(2, 2);
      view.draw();
      c.drawImage(view.context.c.canvas, 0, 0, v.w, v.h);
      c.drawImage(view.mode === "3d" ? view.gl : view.paper, 0, 0, v.w, v.h);
      const bounds = view.frame.getBoundingClientRect();
      for (const text of view.deck.group.querySelectorAll("text")) {
        const r = text.getBoundingClientRect();
        if (!r.width) continue;
        c.fillStyle = text.textContent === st.room ? "#fff" : "#143840";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = "bold " + Math.min(15, 2.38 * v.zoom) + "px sans-serif";
        c.fillText(
          text.textContent,
          r.x - bounds.left + r.width / 2,
          r.y - bounds.top + r.height / 2,
        );
      }
      const a = document.createElement("a");
      a.href = canvas.toDataURL();
      a.download = (st.room || current().name + "-" + st.floor + "F") + ".png";
      a.click();
      return;
    }
  }

  function render(action = "keep", keepScroll = false) {
    if (
      current() &&
      venueKind(R, current()) === "classroom" &&
      requestedDay !== st.date
    )
      void readLessons(st.date);
    if (!st.selected || st.tab !== "places") returnView = null;
    st.mode = st.preferred;
    const list = $("#content"),
      scroll = list.scrollTop;
    const atlas = $("#atlas");
    atlas.dataset.tab = st.tab;
    atlas.dataset.picked =
      st.selected || st.tab === "bus" || st.story ? "yes" : "no";
    atlas.dataset.stop = st.tab === "bus" && st.stopIdx != null ? "yes" : "no";
    atlas.dataset.room = st.room || "";

    const found =
      st.query && st.tab === "places" ? searchResults(st.query) : null;
    const searchingAED = found?.pins[0]?.aed;
    const searchPins = !searchingAED && found?.pins.length ? found.pins : null;
    const pinAreas = new Set(
      searchPins?.map((pin) => facets.get(pin.fid).campus),
    );
    const pinScope =
      found?.board?.scope || (pinAreas.size === 1 ? [...pinAreas][0] : "all");
    syncSearch();

    $("#when").innerHTML = icon("Clock3", 19);
    $("#when").title = st.date + " " + st.time + " · 北京时间";
    $("#when").setAttribute(
      "aria-label",
      "日期与时间 " + st.date + " " + st.time,
    );
    $("#layer-tool").innerHTML = icon("Layers", 19);
    $("#rail-picker").innerHTML = railPicker(st);
    const nav = (key, text, title, active, action = "campus") =>
      btn(
        action,
        key,
        text,
        "campus" + (active && st.tab !== "network" ? " active" : ""),
        title,
        'aria-pressed="' + active + '"',
      );
    $("#campuses").innerHTML =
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
        .join("");
    $("#ranges").replaceChildren();

    const lens =
      st.tab === "bus"
        ? "bus"
        : st.filter === "class" ||
            (current() && R[st.selected] && !st.story && !st.event)
          ? "class"
          : "places";
    atlas.dataset.lens = lens;
    atlas.dataset.picked =
      st.selected ||
      st.org ||
      st.event ||
      st.publisher ||
      st.tab === "bus" ||
      st.story
        ? "yes"
        : "no";
    atlas.dataset.card =
      st.tab === "network" || st.tab === "feeder"
        ? "list"
        : st.story
          ? "story"
          : st.org
            ? "org"
            : st.event
              ? "event"
              : st.publisher
                ? "publisher"
                : st.tab === "bus"
                  ? "bus"
                  : current() && venueKind(R, current()) === "classroom"
                    ? "room"
                    : st.selected
                      ? "place"
                      : st.tab === "news" || st.filter !== "all" || st.query
                        ? "list"
                        : "home";
    $("#tabs").innerHTML = [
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
      .join("");
    $("#place-filter").classList.toggle("on", st.filter !== "all");
    $("#filter-menu").innerHTML = [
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
      .join("");
    updateFold(atlas.classList.contains("folded"));
    const rows = st.tab === "bus" ? getOptions() : [];
    const r = st.tab === "bus" ? selectedTrip(rows) : null;

    const f = current();
    if (st.story && st.spread) {
      const ids = new Set(
        news.get(st.story).places.map((k) => facets.get(k).campus),
      );
      $("#ranges").innerHTML =
        (st.spread !== "all" && ids.size > 1
          ? btn("story-spread", "all", icon("Map", 14) + "所有校区", "range")
          : "") +
        btn("map", "fit", icon("Scan", 14) + "同图查看", "range chosen") +
        btn("story-point", f.id, icon("MapPin", 14) + "回到地点", "range");
    }
    if (searchPins || found?.board) {
      const fit = searchPins
        ? "查看 " + searchPins.length + " 处位置"
        : areaOrder.includes(pinScope)
          ? "仅看校区"
          : "未标站台";
      $("#ranges").innerHTML =
        btn("map", "fit", icon("Scan", 14) + fit, "range chosen") +
        (!found?.board || pinScope === "all"
          ? btn("range", "all", "退出搜索", "range")
          : btn("board-area", "all", "全部乘车点", "range"));
    }
    const pin = atlas.dataset.card === "place";
    $("#venue-pin").hidden = !pin;
    $("#venue-search").hidden = true;
    $("#panel").hidden = pin || atlas.dataset.card === "home";
    if (pin) {
      $("#venue-pin").innerHTML = venueMarker(f);
      $("#venue-search").innerHTML = icon("Search", 19);
    }
    list.innerHTML = pin ? "" : compactPanel(f, r, rows, found);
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
      $("#legendbox").innerHTML = "<i></i>候选轮廓 · 待核实";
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
      newsIds: st.tab === "news" ? feed.newsIds() : new Set(),
      alertIds: new Set(),
    };
    if (searchPins || found?.board) {
      mapState.scope = areaOrder.includes(pinScope) ? pinScope : "all";
      if (mapState.scope !== "all") mapState.campus = pinScope;
      mapState.searchPins = searchPins;
    }
    if (st.org && !orgs[st.org].spaces && !orgs[st.org].mapRefs) {
      const ids = [...new Set(activitySites(st.org).map((row) => row.fid))];
      mapState.query = orgs[st.org].name;
      mapState.searchPins = ids.map((fid) => ({
        fid,
        label: labelOf(facets.get(fid)),
        full: facets.get(fid).name,
      }));
      if (
        ids.length &&
        ids.every((fid) => facets.get(fid).campus === facets.get(ids[0]).campus)
      )
        mapState.scope = mapState.campus = facets.get(ids[0]).campus;
    }
    if (st.org && orgs[st.org].spaces) {
      mapState.query = orgs[st.org].name;
      mapState.searchPins = orgs[st.org].spaces.map(([fid, room]) => ({
        fid,
        label: shortName[facets.get(fid).campus] + " · " + room,
        full: facets.get(fid).name + " " + room,
      }));
    }
    if (st.org && orgs[st.org].mapRefs) {
      mapState.query = orgs[st.org].name;
      const refs = orgs[st.org].mapRefs;
      mapState.searchPins = refs.map((fid) => ({
        fid,
        label: labelOf(facets.get(fid)),
        full: facets.get(fid).name,
      }));
      if (refs.length === 1)
        mapState.scope = mapState.campus = facets.get(refs[0]).campus;
    }
    if (st.filter === "class") mapState.wideFilter = new Set(Object.keys(R));
    mapState.indoor =
      !!db.indoor[f?.id]?.[st.floor] &&
      st.tab === "places" &&
      !st.story &&
      !st.query;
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
    if (st.story && st.spread) {
      mapState.selected = "";
      mapState.scope = st.spread;
      mapState.floor = "";
      const item = news.get(st.story);
      if (mapState.newsIds.size > 1 && mapState.newsIds.size <= 4) {
        mapState.storyPins = [...mapState.newsIds].map((fid) => {
          const f = facets.get(fid),
            campus = shortName[f.campus];
          const room = item.rooms.find(
            (r) => byRoom.get(clean(r))?.fid === fid,
          );
          const reported = Object.keys(reportedRooms).find(
            (r) => reportedRooms[r][0] === f.key && item.at?.[fid]?.includes(r),
          );
          const text = room || reported || labelOf(f);
          const name = text.startsWith(campus) ? text : campus + " · " + text;
          return {
            fid,
            story: true,
            label: name.length > 13 ? name.slice(0, 12) + "…" : name,
            full: name,
          };
        });
      }
    }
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
    syncAddress(r);
  }
  function selectTab(key) {
    if (key === "bus") {
      if (st.tab === "bus") {
        modal("校车时刻表", busTab());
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
  function downloadModel(k) {
    if (!lite && areaOrder.includes(k))
      saveFile(bytes(k), k + ".glb", "model/gltf-binary");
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
        if (el?.closest("#modal")) modal("校车时刻表", busTab());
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
        paintMonth();
        picker
          .querySelector('[data-do=month][data-v="' + v + '"]')
          .focus({ preventScroll: true });
        break;
      }
      case "pick-day":
        month = v.slice(0, 7);
        applyTime(v, st.time);
        paintMonth();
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
      } else if (st.event || st.org || st.publisher) {
        switchLens("places");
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
    clearRelation();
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
      if ($("#modal").open) modal("校车时刻表", busTab());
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
  $("#search-glyph").innerHTML = icon("Search", 18);
  $("#clear").innerHTML = icon("X", 16);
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
    if (
      u.protocol === "file:" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)
    ) {
      modal(
        "在地图中打开",
        hint("复制下方定位参数，粘贴到相同版本地图地址的末尾。") +
          '<input id="share-link" readonly value="' +
          attr("#" + p) +
          '">',
      );
      $("#share-link").select();
      return;
    }
    const fallback = () => {
      modal(
        "分享位置",
        hint("本机预览地址，需在运行预览服务的电脑上打开。") +
          '<input id="share-link" readonly value="' +
          attr(u.href) +
          '">',
      );
      $("#share-link").select();
    };
    if (!navigator.clipboard?.writeText) {
      fallback();
      return;
    }
    navigator.clipboard
      .writeText(u.href)
      .then(() => toast("已复制此位置的本机预览链接"), fallback);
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
      const ride = p.get("trip");
      if (ride && getOptions().some((r) => r.key === ride)) st.rideKey = ride;
      const trip = selectedTrip();
      if (
        trip &&
        p.has("stop") &&
        /^\d+$/.test(p.get("stop")) &&
        +p.get("stop") < trip.route.length
      ) {
        jumpStop(+p.get("stop"));
        return;
      }
      render("initial");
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
    if (panel === "schedule" && st.tab === "bus") modal("校车时刻表", busTab());
    if (panel === "activities" && st.org) orgActivity(st.org);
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
