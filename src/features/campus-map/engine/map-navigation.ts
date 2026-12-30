import { writeClipboardText } from "@/lib/browser/clipboard";
import type { MapController } from "./atlas-entry";
import { requiredElement } from "./dom";
import { t } from "./language";
import { planLevel, profileLevel } from "./levels";
import { validNetwork } from "./network";
import { cleanDate, mapParameters, readMapParams } from "./places";
import { roomKey } from "./room-code";
import type { Ride } from "./rules";
import { exhibits, notices, stopOptions } from "./rules";
import schedule from "./services";
import { $, areaOrder, attr, categories } from "./ui";

export type MapNavigation = ReturnType<typeof createMapNavigation>;
export function createMapNavigation(controller: MapController) {
  const {
    db,
    st,
    facets,
    byRoom,
    news,
    aliases,
    records,
    history,
    nav,
    signal,
    view,
    current,
    browse,
    panorama,
    openFeed,
    openStory,
    openNetwork,
    openFeeder,
    toast,
    normalSheet,
    closeModal,
    modal,
    scheduleModal,
    render,
    setPlace,
    pick,
    restoreTransitStop,
  } = controller;
  const { selectedTrip } = controller.shuttle;
  const { openRelation, openVenue, letterModal } = controller.details;
  const { previewNotice } = controller.browsePanels;
  const { sources: S } = db;
  const base = location.origin;
  let stackLevel = 0;
  const initialState = structuredClone(st);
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
      requiredElement<HTMLInputElement>("#share-link").select();
    };
    void writeClipboardText(u.href).then(
      () => toast(t("已复制位置链接", "Link copied")),
      fallback,
    );
  }
  function goBack(fromStory: boolean) {
    if (stackLevel > 0 && history.state?.atlas) {
      history.back();
      return;
    }
    if (fromStory || st.tab === "news") openFeed("stories");
    else if (st.tab === "bus") panorama();
    else browse();
  }
  function syncAddress(ride: Ride | null | undefined) {
    if (nav.syncing) return;
    const params = mapParameters(st, current(), ride);
    // Write a navigation entry only when the user's selection changes. Search typing,
    // zooming and layer visibility do not flood browser history.
    try {
      const previous = history.state;
      const key = params.toString();
      if (previous?.atlas === key) {
        nav.replaceNext = false;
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
      const replace = nav.replaceNext || !previous?.atlas;
      const level = replace ? stackLevel : stackLevel + 1;
      history[replace ? "replaceState" : "pushState"](
        { atlas: key, level, returnView: nav.returnView },
        "",
        dest,
      );
      stackLevel = level;
    } catch {
      /* Standalone previews in opaque-origin iframes may disable session history. */
    }
    nav.replaceNext = false;
  }
  function loadSelection(p: URLSearchParams) {
    if (p.get("mode") === "2d") st.preferred = st.mode = "2d";
    const param = (key: string) => p.get(key) ?? "";
    const room = byRoom.get(roomKey(param("room"), byRoom));
    const fid = aliases.get(param("place"));
    const campus = param("campus");
    if (cleanDate(param("date"))) st.date = param("date");
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(param("time")))
      st.time = param("time");

    if (Object.hasOwn(schedule.feeders, param("feeder"))) {
      openFeeder(param("feeder"), fid);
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
      if (p.has(type) && openRelation(type, param(type), true)) return;
    if (p.get("tab") === "bus" && !p.has("from")) {
      st.tab = "bus";
      render("initial");
      return;
    }
    if (areaOrder.includes(campus)) st.scope = st.campus = campus;
    else if (Object.hasOwn(view.world.extents, param("scope"))) {
      st.scope = param("scope");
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
      const n = record
        ? notices.find((a) => String(a.source) === record)
        : undefined;
      if (n) {
        previewNotice(n);
        letterModal(n.source);
        return;
      }
      const e = record
        ? exhibits.find((a) => String(a.source) === record)
        : undefined;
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
      stopOptions.includes(Number(p.get("from"))) &&
      stopOptions.includes(Number(p.get("to")))
    ) {
      st.from = Number(p.get("from"));
      st.to = Number(p.get("to"));
      st.tab = "bus";
      st.mode = st.preferred;
      st.rideKey = p.get("trip") || "";
      const requestedStop = p.get("stop");
      if (/^\d+$/.test(requestedStop || "")) st.stopIdx = Number(requestedStop);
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
        planLevel(db, facets.get(fid), param("floor")) ||
        profileLevel(db, facets.get(fid), param("floor"))
      )
        st.floor = param("floor");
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
      Object.hasOwn(categories, param("filter")) &&
      !["guess", "other"].includes(param("filter"))
    )
      st.filter = param("filter");
    render("initial");
  }
  let previousAddress = "";
  function start() {
    nav.syncing = true;
    closeModal();
    normalSheet();
    const wasLost = $("#atlas").classList.contains("gpu-lost");
    Object.assign(st, structuredClone(initialState));
    if (wasLost) st.preferred = st.mode = "2d";
    const p = readMapParams(location.search, location.hash);
    stackLevel = history.state?.level || 0;
    const entry = history.state;
    loadSelection(p);
    if (st.selected) nav.returnView = entry?.returnView || null;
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
    nav.syncing = false;
    nav.replaceNext = false;
    previousAddress = location.href;
  }

  window.addEventListener("popstate", start, { signal });
  window.addEventListener(
    "hashchange",
    () => {
      if (location.href !== previousAddress) start();
    },
    { signal },
  );
  return { start, shareLocation, goBack, syncAddress };
}
