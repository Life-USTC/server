import { reportMapAction } from "@/lib/metrics/map-action";
import type { MapController } from "./atlas-entry";
import { t } from "./language";
import type { RouteAction } from "./map-actions";
import type { MapNavigation } from "./map-navigation";
import { updateFold } from "./map-toolbar";
import { busStopName, routeLabel } from "./rules";
import schedule from "./services";
import { englishStationName } from "./stations";
import { $, $$, clean } from "./ui";

export function bindMapControls(
  controller: MapController,
  navigation: MapNavigation,
  routeAction: RouteAction,
) {
  const {
    signal,
    st,
    nav,
    media,
    mapMenus,
    render,
    normalSheet,
    panoramic,
    panorama,
    browse,
    pick,
    chooseRoom,
    releaseVenue,
    resetQuery,
    openStory,
    openFeed,
    openFeeder,
    closeModal,
    refreshScheduleModal,
    toast,
  } = controller;
  const { searchResults, rememberAEDOrigin } = controller.browsePanels;
  const { openRelation } = controller.details;
  const { openTransit, selectedTrip, recordedTime } = controller.shuttle;
  const { goBack } = navigation;
  function listen<K extends keyof DocumentEventMap>(
    node: Document,
    name: K,
    handler: (event: DocumentEventMap[K]) => void,
  ) {
    node.addEventListener(name, handler, { signal });
  }
  listen(document, "click", (e) => {
    if (!(e.target instanceof Element)) return;
    const target = e.target.closest<HTMLElement>("[data-do]");
    if (target && mapMenus.chooser.contains(target))
      mapMenus.chooser.hidePopover();
    if (target?.dataset.do) {
      e.preventDefault();
      routeAction(target.dataset.do, target.dataset.v, target);
    }
  });
  $("#modal").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  listen(document, "keydown", (e) => {
    if (!(e.target instanceof HTMLElement || e.target instanceof SVGElement))
      return;
    if (
      (e.key === "Enter" || e.key === " ") &&
      e.target.classList.contains("room-shape")
    ) {
      e.preventDefault();
      closeModal();
      if (e.target.dataset.v) chooseRoom(e.target.dataset.v);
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
      if (mapMenus.handleEscape(e)) return;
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
  $("#search").addEventListener("input", () => {
    const r = st.tab === "bus" ? selectedTrip() : null;
    if (r) {
      const end = recordedTime(r, r.end);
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

    rememberAEDOrigin();
    nav.replaceNext = !!st.query;
    st.story = "";
    st.spread = "";
    st.query = $("#search").value.trim().slice(0, 90);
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
    $("#search").blur();
    if (x.pins[0]?.aed) {
      resetQuery();
      normalSheet();
      st.aed = true;
      render("keep", true);
      return;
    }
    const exactRail = $$(".transport-hits [data-do=station]").find((b) =>
      [b.dataset.v, englishStationName(b.dataset.v || "")].some(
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
      $(".transport-hits button")?.click();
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
    else if (x.stations.length) routeAction("bus-at", String(x.stations[0]));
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
    if (!(el instanceof HTMLSelectElement)) return;
    if (el.id === "news-campus") {
      openFeed(st.newsFilter);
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
  let handleY: number | null = null;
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
}
