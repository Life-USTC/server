import { unzlibSync } from "fflate";
import { reportMapAction } from "@/lib/metrics/map-action";
import { createSession } from "./atlas-session";
import type { MapInput, MapReturnView } from "./atlas-types";
import { type BrowsePanels, createBrowsePanels, empty } from "./browse-panels";
import { classroomSchedules } from "./classroom";
import { setContent } from "./content";
import { createDetailPanels, outdoors } from "./detail-panels";
import { catalogue } from "./discover";
import { requiredElement } from "./dom";
import { floorControls } from "./floorControls";
import { t } from "./language";
import { Viewer, type ViewerAction } from "./map";
import { createMapActions } from "./map-actions";
import { bindMapControls } from "./map-controls";
import { createMapMenus } from "./map-menus";
import { createMapNavigation } from "./map-navigation";
import { menus } from "./meal-view";
import { displayName } from "./names";
import { TransitLayer, validNetwork } from "./network";
import {
  badge,
  hint,
  joinNames,
  links,
  note,
  placeName,
  section,
} from "./panel-ui";
import { priority } from "./place-search";
import { cleanDate, mapParameters, readMapParams } from "./places";
import { bindPreview } from "./preview";
import { recordLoader } from "./records";
import { createMapRenderer } from "./render-map";
import type { Ride } from "./rules";
import {
  availability,
  busStopName,
  compactDate,
  examDay,
  stopByCampus,
  visibleNotices,
} from "./rules";
import schedule from "./services";
import { shuttlePanel } from "./shuttlePanel";
import { stories } from "./stories";
import { fetchTimetable } from "./transit-loader";
import {
  $,
  btn,
  clean,
  esc,
  iBtn,
  icon,
  placeTitle,
  shortName,
  url,
} from "./ui";

interface MapHistory {
  readonly state: App.PageState;
  back(): void;
  pushState(state: App.PageState, title: string, url: URL): void;
  replaceState(state: App.PageState, title: string, url?: URL): void;
}

interface MapHost {
  history: MapHistory;
  signal: AbortSignal;
  onRoomChange(room: string): void;
  toast(message: string): void;
}

export function mountMap(input: MapInput, host: MapHost) {
  const controller = createController(
    input,
    host,
    (action, value) => routeAction(action, value),
    (ride) => navigation.syncAddress(ride),
  );
  const navigation = createMapNavigation(controller);
  const routeAction = createMapActions(controller, navigation);
  bindMapControls(controller, navigation, routeAction);
  navigation.start();
  void controller.loadTransit();
  return () => controller.view.destroy();
}
export type MapController = ReturnType<typeof createController>;

function createController(
  input: MapInput,
  { history, signal, onRoomChange, toast }: MapHost,
  routeAction: (action: string, value: string) => void,
  syncAddress: (ride: Ride | null | undefined) => void,
) {
  const session = createSession(input);
  const { db, st, all, facets, byRoom, entries, news, records, articleIndex } =
    session;
  const { campuses: C, rooms: R, sources: S, transit: B, lite } = db;
  const nav: {
    syncing: boolean;
    replaceNext: boolean;
    returnView: MapReturnView | null;
  } = { syncing: true, replaceNext: false, returnView: null };
  const media = matchMedia("(max-width: 800px)");
  const lessons = classroomSchedules(entries, signal, (fid, date) =>
    details.refreshAgendas(fid, date),
  );
  const bytes = lite
    ? null
    : async (id: string) => {
        const res = await fetch(`/atlas/models/${id}.bin`, { signal });
        if (!res.ok) throw new Error(id);
        return unzlibSync(new Uint8Array(await res.arrayBuffer()));
      };
  let timetableStatus: "loading" | "error" | "ready" = "loading";
  const noticesOf = (id: string | null) => visibleNotices(st.date, st.time, id);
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
  const source = (id: string | number, title?: string, kind = "source") => {
    const v = S[id];
    if (!v) return "";
    return url(v[1], title || displayName(v[0]), kind);
  };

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
  function setPlace(fid: string, room = "", preserve = false) {
    const f = facets.get(fid);
    if (!f) return false;
    const entry = byRoom.get(clean(room));
    st.story = "";
    st.spread = "";
    st.selected = fid;
    st.campus = f.campus;
    st.scope = f.campus;
    st.room = entry?.fid === fid ? entry.code : "";
    st.floor = st.room && entry ? entry.floor : "";
    if (!preserve) {
      st.tab = "places";
      st.mode = st.preferred;
      st.stopIdx = null;
      resetQuery();
    }
    if (f.kind === "candidate") st.layers.candidates = true;
    return true;
  }
  function pick(fid: string, room = "", action: ViewerAction = "focus") {
    if (!nav.syncing && !st.selected && st.tab === "places" && !st.query) {
      const { campus, scope, filter, preferred } = st;
      const { cx, cy, zoom } = view.v;
      nav.returnView = {
        campus,
        scope,
        filter,
        preferred,
        camera: { cx, cy, zoom },
      };
      try {
        history.replaceState({ ...history.state, mapView: nav.returnView }, "");
      } catch {}
    }
    const changed = fid !== st.selected || room !== st.room;
    if (!setPlace(fid, room)) return;
    if (!nav.syncing && changed && action !== "keep")
      reportMapAction(st.room ? "room" : "place");
    else if (!nav.syncing && changed && st.room) reportMapAction("room");

    $("#atlas").classList.remove("folded");
    normalSheet();
    render(action);
  }
  function chooseRoom(code: string) {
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
  function openStory(id: string) {
    const a = news.get(id);
    if (!a && !records.reading?.[id]) return false;
    location.assign(
      a?.external ? a.external : "/news/" + encodeURIComponent(id),
    );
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
        openStory(st.story);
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
          esc(
            joinNames(
              f.restaurants
                .map((k) => facets.get(k))
                .filter((r) => r !== undefined)
                .map(placeName),
            ),
          ) +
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
            ? details.placeTime(f)
            : "";
      return title + detail;
    },
    signal,
  );
  function openFeeder(name: string, id = "") {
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

  const browsePanels: BrowsePanels = createBrowsePanels({
    db,
    st,
    all,
    entries,
    byRoom,
    facets,
    view,
    feed,
    mealPanel,
    relationSearch: (query) => details.relationSearch(query),
    relationResults: (hits, last) => details.relationResults(hits, last),
    noticesOf,
    openTransit: (from, to, key) => shuttle.openTransit(from, to, key),
    browseMeals,
    chooseRoom,
    pick,
    render,
    source,
    dateBadge,
    timetableFeedback,
  });
  const { featureRow, alternate } = browsePanels;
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
  });
  const shuttle = shuttlePanel({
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

  const {
    openTransit,
    stopName,
    departuresAt,
    boardingMenu,
    busTab,
    selectedTrip,
    setStop,
  } = shuttle;
  const details: ReturnType<typeof createDetailPanels> = createDetailPanels({
    st,
    db,
    facets,
    all,
    entries,
    view,
    feed,
    records,
    lessons,
    directory,
    mealPanel,
    browse: () => browsePanels,
    departuresAt,
    stopName,
    boardingMenu,
    noticesOf,
    current,
    panoramic,
    recordsAction,
    timetableFeedback,
    source,
    modal,
    writeVenueAddress,
  });
  const { openVenue } = details;
  function writeVenueAddress(section: string) {
    if (!nav.syncing && location.pathname.startsWith("/campus/map")) {
      const u = new URL(location.href),
        was = u.searchParams.get("panel") === "place";
      u.searchParams.set("panel", "place");
      u.searchParams.set("section", section);
      history[was ? "replaceState" : "pushState"](
        { ...history.state, venuePage: true },
        "",
        u,
      );
    }
  }
  function modal(title: string, body: string) {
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
    requiredElement("#modal-inner .modal-content").scrollTop = 0;
  }
  function scheduleModal() {
    modal(t("校车时刻表", "Shuttle timetable"), busTab());
    requiredElement("#modal .modal-content").dataset.timetablePanel = "";
  }
  function refreshScheduleModal() {
    const panel = $("#modal[open] [data-timetable-panel]");
    if (st.tab !== "bus" || !panel) return;
    const active = document.activeElement;
    const control = active && panel.contains(active) ? active.id : "";
    setContent(panel, busTab());
    if (control)
      panel
        .querySelector<HTMLElement>("#" + control)
        ?.focus({ preventScroll: true });
  }
  function leavePage() {
    if (nav.syncing || !location.pathname.startsWith("/campus/map")) return;
    const u = new URL(location.href);
    if (u.searchParams.get("panel") !== "place") return;
    u.searchParams.delete("panel");
    u.searchParams.delete("section");
    history.replaceState({ ...history.state, venuePage: false }, "", u);
  }
  $("#modal").addEventListener("cancel", leavePage, { signal });
  function closeModal() {
    if ($("#modal").open) {
      leavePage();
      $("#modal").close();
    }
  }

  const mapMenus = createMapMenus({
    st,
    signal,
    applyTime,
    pickDayWithKeyboard: (date) => routeAction("pick-day", date),
  });
  function applyTime(d: string, time: string) {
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
      if (a) {
        openStory(st.story);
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
    const saved = nav.returnView;
    nav.replaceNext = true;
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
  const { updateCutaway } = floorControls({ st, R, view });
  const loader = recordLoader(
    signal,
    records.accept,
    () => {
      render("keep", true, false);
      const section = document.querySelector<HTMLElement>(
        "#modal[open] .venue-body",
      )?.dataset.section;
      if (section) openVenue(section);
    },
    records.clear,
  );
  function recordsAction() {
    return loader.action
      ? btn(
          "more-records",
          "",
          loader.action === "retry"
            ? t("重试加载相关内容", "Retry loading related content")
            : t("加载更多相关内容", "Load more related content"),
          "inline-action",
        )
      : "";
  }

  function render(
    action: ViewerAction = "keep",
    keepScroll = false,
    writeAddress = true,
  ): void {
    renderMap(action, keepScroll, writeAddress);
  }
  const renderMap = createMapRenderer({
    db,
    st,
    all,
    byRoom,
    facets,
    view,
    browse: browsePanels,
    details,
    shuttle,
    directory,
    loader,
    overviewTool,
    media,
    signal,
    news,
    timetableStatus: () => timetableStatus,
    clearReturnView: () => {
      nav.returnView = null;
    },
    current,
    panoramic,
    syncSearch,
    onRoomChange,
    toast,
    updateCutaway,
    syncAddress,
  });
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
  function refreshTimetable(action: ViewerAction = "keep") {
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

  return {
    ...session,
    signal,
    history,
    nav,
    media,
    view,
    lessons,
    details,
    browsePanels,
    shuttle,
    loader,
    mapMenus,
    overviewTool,
    render,
    modal,
    closeModal,
    scheduleModal,
    refreshScheduleModal,
    syncSearch,
    resetQuery,
    toast,
    current,
    about,
    normalSheet,
    releaseVenue,
    setPlace,
    pick,
    chooseRoom,
    browse,
    panorama,
    panoramic,
    openStory,
    openFeed,
    openFeeder,
    openNetwork,
    loadTransit,
    restoreTransitStop,
    retryTransit: () => {
      if (timetableStatus === "error") void loadTransit(true);
    },
  };
}
