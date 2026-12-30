import { buildingFloors } from "../floors";
import type { MapData, MapFeature, MapState, RoomEntry } from "./atlas-types";
import type { BrowsePanels } from "./browse-panels";
import { setContent } from "./content";
import type { createDetailPanels } from "./detail-panels";
import type { MapCatalogue } from "./discover";
import { t } from "./language";
import { mapLevel } from "./levels";
import type { Viewer, ViewerAction, ViewerState } from "./map";
import { createToolbar, updateFold } from "./map-toolbar";
import { displayName } from "./names";
import { countLabel, placeName } from "./panel-ui";
import { platformEstimate } from "./platform";
import type { MapStory, recordLoader } from "./records";
import {
  boardingReferences,
  busStopName,
  type Ride,
  upcomingShuttles,
} from "./rules";
import type { shuttlePanel } from "./shuttlePanel";
import { $, areaOrder, btn, esc, icon, labelOf } from "./ui";
import policy from "./venue-data";

interface MapRendererOptions {
  db: Pick<MapData, "campuses" | "rooms" | "transit">;
  st: MapState;
  all: readonly MapFeature[];
  byRoom: ReadonlyMap<string, RoomEntry>;
  facets: ReadonlyMap<string, MapFeature>;
  view: Pick<Viewer, "world" | "show" | "transit">;
  browse: Pick<BrowsePanels, "searchResults">;
  details: Pick<
    ReturnType<typeof createDetailPanels>,
    "compactPanel" | "showClassCard" | "venueMarker"
  >;
  shuttle: Pick<ReturnType<typeof shuttlePanel>, "getOptions" | "selectedTrip">;
  directory: Pick<MapCatalogue, "groups">;
  loader: Pick<ReturnType<typeof recordLoader>, "select">;
  overviewTool: HTMLButtonElement;
  media: MediaQueryList;
  signal: AbortSignal;
  news: ReadonlyMap<string, MapStory>;
  timetableStatus(): "loading" | "ready" | "error";
  clearReturnView(): void;
  current(): MapFeature | undefined;
  panoramic(): boolean;
  syncSearch(): void;
  onRoomChange(room: string): void;
  toast(message: string): void;
  updateCutaway(f: MapFeature | undefined): void;
  syncAddress(ride: Ride | null): void;
}

function centerSelectedRoom(list: HTMLElement) {
  const activeRoom = list.querySelector(".mini-rooms .on");
  const box = activeRoom?.parentElement;
  if (
    !activeRoom ||
    !box ||
    (box.scrollHeight <= box.clientHeight && box.scrollWidth <= box.clientWidth)
  )
    return;
  const outer = box.getBoundingClientRect();
  const inner = activeRoom.getBoundingClientRect();
  box.scrollLeft = inner.left - outer.left + (inner.width - outer.width) / 2;
  box.scrollTop = inner.top - outer.top + (inner.height - outer.height) / 2;
}

// Synchronize panels and view state on an action or when selected data arrives.
// The Viewer handles animation and camera input without rebuilding these panels.
export function createMapRenderer({
  db: { campuses: C, rooms: R, transit: B },
  st,
  all,
  byRoom,
  facets,
  view,
  browse,
  details,
  shuttle,
  directory,
  loader,
  overviewTool,
  media,
  signal,
  news,
  timetableStatus,
  clearReturnView,
  current,
  panoramic,
  syncSearch,
  onRoomChange,
  toast,
  updateCutaway,
  syncAddress,
}: MapRendererOptions) {
  const pendingFloors = new Set<string>();
  const updateToolbar = createToolbar(st);

  return function render(
    action: ViewerAction = "keep",
    keepScroll = false,
    writeAddress = true,
  ) {
    if (!st.selected || st.tab !== "places") clearReturnView();
    st.mode = st.preferred;
    const list = $("#content"),
      scroll = list.scrollTop;
    const atlas = $("#atlas");
    const rows = st.tab === "bus" ? shuttle.getOptions() : [];
    const r = st.tab === "bus" ? shuttle.selectedTrip(rows) : null;
    atlas.dataset.tab = st.tab;
    atlas.dataset.picked =
      st.selected || st.tab === "bus" || st.story ? "yes" : "no";
    atlas.dataset.stop = r && st.stopIdx != null ? "yes" : "no";
    atlas.dataset.room = st.room || "";
    onRoomChange(st.tab === "places" && !st.query ? st.room : "");

    let found =
      st.query && st.tab === "places" ? browse.searchResults(st.query) : null;
    const selected = current();
    const targets = st.query
      ? (found?.tagged ?? [])
      : selected
        ? [selected.id]
        : [];
    const children = targets.length
      ? all
          .filter((f) => f.parent && targets.includes(f.parent))
          .map((f) => f.id)
      : [];
    if (
      loader.select(found?.term ?? st.query, [...targets, ...children]) &&
      found
    )
      found = browse.searchResults(st.query);
    const searchingAED = found?.pins[0]?.aed;
    const searchPins = !searchingAED && found?.pins.length ? found.pins : null;
    const pinAreas = new Set(
      searchPins?.flatMap(({ fid }) => {
        const campus = facets.get(fid)?.campus;
        return campus ? [campus] : [];
      }),
    );
    const pinScope =
      found?.board?.scope ||
      (pinAreas.size === 1 ? (pinAreas.values().next().value ?? "all") : "all");
    syncSearch();

    $("#ranges").replaceChildren();
    overviewTool.hidden =
      st.tab !== "places" || st.scope === "all" || !!st.query || !!st.story;

    const lens =
      st.tab === "bus" || st.tab === "feeder"
        ? "bus"
        : st.filter === "class" ||
            (details.showClassCard(current()) && !st.story)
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
            : details.showClassCard(current())
              ? "room"
              : st.selected
                ? "place"
                : st.tab === "news" || st.filter !== "all" || st.query
                  ? "list"
                  : "home";
    const activeScope =
      searchPins || found?.board
        ? pinScope
        : panoramic() || st.spread === "all"
          ? "all"
          : st.spread || st.scope;
    updateToolbar(lens, activeScope, !!found?.board);
    updateFold(atlas.classList.contains("folded"));
    const f = current();
    if (searchPins || found?.board) {
      const fit = searchPins
        ? t(
            `查看 ${searchPins.length} 处位置`,
            `Show ${countLabel(searchPins.length, "", "location")}`,
          )
        : areaOrder.includes(pinScope)
          ? t("仅看校区", "Only this campus")
          : timetableStatus() === "ready"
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
    if (pin && f) {
      setContent($("#venue-pin"), details.venueMarker(f));
    }
    const openRoomPicker =
      list.querySelector<HTMLDetailsElement>(".room-picker[open]")?.dataset
        .roomPicker;
    const backToRide =
      st.tripReturn && st.tab === "places" && st.room
        ? btn(
            "return-stop",
            "",
            icon("ChevronLeft", 15) + esc(st.tripReturn.text),
            "inline-action back-ride",
            t("返回校车站", "Back to shuttle stop"),
          )
        : "";
    setContent(
      list,
      backToRide +
        (pin ? "" : details.compactPanel(f, r, rows, found ?? undefined)),
    );
    const roomPicker = list.querySelector<HTMLDetailsElement>(".room-picker");
    if (roomPicker && roomPicker.dataset.roomPicker === openRoomPicker)
      roomPicker.open = true;
    centerSelectedRoom(list);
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
      areaOrder.flatMap((campus): [string, string][] =>
        boardingReferences(B, st.date, campus).flatMap(({ fid, label }) =>
          fid ? [[fid, busStopName(label)]] : [],
        ),
      ),
    );
    const mapState: ViewerState = {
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
      newsIds: new Set<string>(),
      alertIds: new Set<string>(),
    };
    if (searchPins || found?.board) {
      mapState.scope = areaOrder.includes(pinScope) ? pinScope : "all";
      if (mapState.scope !== "all") mapState.campus = pinScope;
      mapState.searchPins = searchPins;
    }
    if (st.filter === "class") mapState.wideFilter = new Set(Object.keys(R));
    if (
      f &&
      R[f.id]?.floors[st.floor] &&
      st.tab === "places" &&
      !st.story &&
      !st.query
    ) {
      const building = view.world.byId.get(f.id);
      mapState.indoorRequested = Boolean(building);
      if (building && !building.indoor && !pendingFloors.has(f.id)) {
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
                label: at ? `${labelOf(f)} · ${displayName(at)}` : labelOf(f),
                full: `${placeName(f)} ${displayName(at) || "AED"}`,
              },
            ]
          : [];
      });
    view.transit?.set(st);
    view.show(
      mapState,
      r && estimate ? { ...r, platformArrival: estimate.value } : r,
      action,
    );
    updateCutaway(f);
    if (writeAddress) syncAddress(r);
  };
}
