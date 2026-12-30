import { reportMapAction } from "@/lib/metrics/map-action";
import type { MapController } from "./atlas-entry";
import { english, t } from "./language";
import { planLevel, profileLevel } from "./levels";
import type { MapNavigation } from "./map-navigation";
import { updateFold } from "./map-toolbar";
import { floorLabel, infoLine, quickRow, section } from "./panel-ui";
import {
  boardingReferences,
  campusForStop,
  notices,
  rideOptions,
  stopByCampus,
  stopOptions,
} from "./rules";
import schedule from "./services";
import { $, areaOrder, campusFull, esc, placeTitle } from "./ui";

export type RouteAction = ReturnType<typeof createMapActions>;
export function createMapActions(
  controller: MapController,
  navigation: MapNavigation,
) {
  const {
    st,
    db,
    facets,
    news,
    view,
    loader,
    lessons,
    media,
    overviewTool,
    mapMenus,
    current,
    normalSheet,
    panoramic,
    panorama,
    browse,
    pick,
    chooseRoom,
    releaseVenue,
    syncSearch,
    resetQuery,
    openStory,
    openFeed,
    openFeeder,
    openNetwork,
    closeModal,
    modal,
    scheduleModal,
    refreshScheduleModal,
    render,
    toast,
    about,
  } = controller;
  const { openVenue, overviewPanel, letterModal, orgSpaces, openRelation } =
    controller.details;
  const { jumpStop, openTransit, selectedTrip, travel } = controller.shuttle;
  const { showAED, explore } = controller.browsePanels;
  const { goBack, shareLocation } = navigation;
  const B = db.transit;
  function switchLens(key: string) {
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
  function extraAction(a: string, v: string, el?: HTMLElement) {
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
        view.transit?.focusExit(view, v);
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
        const value: unknown = JSON.parse(v);
        if (
          !Array.isArray(value) ||
          value.length !== 3 ||
          !value.every((part): part is string => typeof part === "string")
        )
          break;
        const [fid, id, room] = value;
        const building = facets.get(fid);
        if (!building) break;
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
            ),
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
        controller.retryTransit();
        break;
      default:
        return false;
    }
    return true;
  }
  function selectTab(key: string) {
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
  function routeAction(a: string, v = "", el?: HTMLElement): void {
    if (a !== "fold" && a !== "map" && a !== "view" && a !== "close")
      $("#atlas").classList.remove("folded");
    if (extraAction(a, v, el) || mapMenus.handleAction(a, v, el)) return;
    switch (a) {
      case "floor-close":
        pick(st.selected, "", "keep");
        break;
      case "aed-focus": {
        if (st.aed) {
          pick(v);
          break;
        }
        const feature = view.world.byId.get(v);
        if (!feature) break;
        const [x, y] = feature.p,
          zoom = 1.35;
        view.moveTo(
          { cx: x - view.sidebarWidth() / 2 / zoom, cy: y, zoom },
          true,
        );
        break;
      }
      case "feeder":
        openFeeder(v, el?.dataset.boarding || st.selected || st.boarding);
        break;
      case "aed":
        showAED();
        break;
      case "campus":
        if (st.filter === "class" && !st.selected) browse(v, "class");
        else if (
          st.spread &&
          news.get(st.story)?.places.some((k) => facets.get(k)?.campus === v)
        )
          routeAction("story-spread", v);
        else if (st.tab === "news" && !st.story) openFeed(st.newsFilter);
        else browse(v);
        break;
      case "range":
        if (st.tab === "news" && !st.story) openFeed(st.newsFilter);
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
        openStory(v.split("|")[0]);
        break;
      case "story-point":
        openStory(st.story);
        if (media.matches) normalSheet();
        break;
      case "story-spread": {
        const a = news.get(st.story);
        const id =
          v === "all"
            ? st.selected
            : a?.places.find((k) => facets.get(k)?.campus === v);
        if (id) openStory(st.story);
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
        {
          const place = facets.get(v);
          if (place) travel(place);
        }
        break;
      case "boarding":
        reportMapAction("route");
        {
          const params: unknown = JSON.parse(v);
          if (Array.isArray(params)) {
            const [from, to, key] = params;
            if (
              typeof from === "number" &&
              typeof to === "number" &&
              typeof key === "string"
            )
              openTransit(from, to, key);
          }
        }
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
        const ref = boardingReferences(B, st.date, campusForStop[+v]).find(
          (x) => x.id === +v && x.out.length && x.fid,
        );
        if (ref?.fid) pick(ref.fid);
        else browse(campusForStop[+v], "bus");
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
        {
          const [from, to] = v.split(",").map(Number);
          openTransit(from, to);
        }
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
        if (el?.dataset.from && el.dataset.to)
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

  return routeAction;
}
