import {
  type Bounds,
  bounds,
  type Camera,
  type CameraTarget,
  type Campus,
  type CampusSurface,
  ContextMap,
  campusesInFrame,
  corners,
  fitView,
  type Point,
  tileFrame,
  tiltAngle,
  visibleSites,
  type World,
} from "@life-ustc/campus-map";
import type { CampusRenderer } from "@life-ustc/campus-map/gpu";
import services from "../data/services.json";
import type {
  MapData,
  MapFeature,
  MapSearchPin,
  MapState,
} from "./atlas-types";
import { type CityRide, cityMap, routeExtent } from "./city";
import { setContent } from "./content";
import { districtName } from "./district-names";
import { deck, type FloorDeck, floorHeight } from "./indoor";
import { t } from "./language";
import { stationEntries, stations } from "./network-data";
import type { ShuttleRide, UpcomingShuttle } from "./rules";
import type { TransitLayer } from "./transit-layer";
import { $, $$, btn, iBtn } from "./ui";
import { CampusCaptions } from "./viewer-captions";
import {
  clamp,
  edgeDistanceSquared,
  insideRing,
  makePoly,
  placement,
  prepareTile,
  project,
  transform,
} from "./viewer-geometry";
import { bindMapGestures, type PointerContact } from "./viewer-gestures";
import { ViewerLabels } from "./viewer-labels";
import { PaperRenderer } from "./viewer-paper";

type ModelLoader = (id: string) => Promise<Uint8Array>;
export type ViewerAction = "initial" | "keep" | "reset" | "focus";
type ViewTarget = CameraTarget & { tilt?: number };
type SceneFrame = Camera & {
  selection: string | null | undefined;
  fleet: string | undefined;
};
type MotionRaster = Camera & {
  flat: boolean;
  distant: boolean;
  detail: SceneFrame | null;
  labels?: Camera;
};
type CampusWalk = NonNullable<
  NonNullable<Campus["architecture"]>["walks"]
>[number];

export type ViewerCampus = Campus<MapFeature> & {
  loaded?: boolean;
  loading?: boolean;
  retryAt?: number;
  tileRequested?: boolean;
  tileRetryAt?: number;
  tile?: (Camera & { image: HTMLCanvasElement }) | null;
  paperSurfaces?: CampusSurface[];
  paperWalks?: CampusWalk[];
};

export type ResolvedMapPin = MapSearchPin & { f: MapFeature };

export interface ViewerState
  extends Pick<
    MapState,
    | "campus"
    | "selected"
    | "scope"
    | "mode"
    | "layers"
    | "filter"
    | "tab"
    | "stopIdx"
    | "floor"
    | "story"
    | "spread"
    | "room"
    | "newsFilter"
  > {
  shuttles: UpcomingShuttle[];
  venuePin: boolean;
  wideFilter: Set<string> | null;
  transitMarks: Map<string, string>;
  newsIds: Set<string>;
  alertIds: Set<string>;
  indoorRequested?: boolean;
  aedPins?: MapSearchPin[];
  searchPins?: MapSearchPin[] | null;
  storyPins?: MapSearchPin[];
}

type FloorBuilding = MapFeature & { h: number; lv: number };

function hasFloorDimensions(
  feature: MapFeature | undefined,
): feature is FloorBuilding {
  return feature?.h !== undefined && feature.lv !== undefined;
}

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const dataSaver = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    ?.saveData;

export class Viewer {
  readonly frame: HTMLElement;
  readonly paper: HTMLCanvasElement;
  readonly gl: HTMLCanvasElement;
  readonly labels: HTMLElement;
  readonly captions: HTMLElement;
  readonly world: World<MapFeature, ViewerCampus>;
  readonly groups: Record<string, string[]>;
  readonly nearRail: Record<string, string[]> = {};
  readonly context: ContextMap;
  readonly ctx: CanvasRenderingContext2D;
  readonly v: Camera = {
    w: 0,
    h: 0,
    cx: 0,
    cy: 0,
    zoom: 1,
    theta: 0,
    tilt: 0.58,
  };
  readonly inputs = new Map<number, PointerContact>();
  private readonly events = new AbortController();
  private readonly labelRenderer = new ViewerLabels(this);
  private readonly captionRenderer = new CampusCaptions(this);
  private readonly paperRenderer = new PaperRenderer(this);
  private readonly motion: HTMLCanvasElement;
  private readonly themeObserver: MutationObserver;
  private readonly resize: ResizeObserver;
  private transition = 0;
  private starting = false;
  private indoorRequested = false;
  private loadingNearby = false;
  private nearbyRetryAt = 0;
  private tracePath = "";
  private scaleValue?: number;
  private raster: MotionRaster | null = null;
  private detail: SceneFrame | null = null;
  private routeBounds: Bounds | null = null;
  private spreadBounds: Bounds | null = null;
  private fitZoom = 1;

  destroyed = false;
  flatFloor = false;
  dragging = false;
  userMoved = false;
  raf = 0;
  wheelTimer: ReturnType<typeof setTimeout> | null = null;
  destination: ViewTarget | null = null;
  gpu: CampusRenderer<ShuttleRide> | null = null;
  transit: TransitLayer | undefined;
  deck: FloorDeck | null = null;
  clearPreview?: () => void;
  onRide?: (ride: ShuttleRide) => void;
  campusTags: { rect: Bounds }[] = [];
  mode: MapState["mode"] | undefined;
  site: ViewerCampus | undefined;
  f: MapFeature | undefined;
  floor = "";
  room = "";
  scope = "";
  spread = "";
  selectedStory = "";
  newsFilter: MapState["newsFilter"] | undefined;
  newsIds = new Set<string>();
  alertIds = new Set<string>();
  transitMarks = new Map<string, string>();
  showNews = false;
  grouped = false;
  venuePin = false;
  route = false;
  ride: CityRide | null | undefined;
  wideFilter: Set<string> | null = null;
  filter: MapState["filter"] = "all";
  layers: MapState["layers"] = {
    labels: true,
    gates: true,
    service: true,
    notices: true,
    candidates: false,
  };
  shuttles: UpcomingShuttle[] = [];
  aedPins: ResolvedMapPin[] = [];
  searchPins: ResolvedMapPin[] = [];
  spreadPoints: MapFeature[] = [];
  visible: ViewerCampus[] = [];
  smallSites = new Set<string>();
  baseZoom = 1;
  minZoom = 1;
  maxZoom = 1;

  constructor(
    readonly db: MapData,
    private readonly modelFn: ModelLoader | null,
    readonly select: (id: string | null) => void,
    private readonly fallback: () => void,
    readonly openCampus: (id: string) => void,
  ) {
    this.frame = $("#mapview");
    this.paper = $("#paper");
    this.gl = $("#scene");
    this.labels = $("#labels");
    this.world = campusesInFrame(db.campuses, services.groups);
    for (const id of Object.keys(db.rooms)) {
      const f = this.world.byId.get(id);
      if (f) {
        f.hasPlan = true;
        f.lv ||= Math.max(...Object.keys(db.rooms[id].floors).map(Number));
        f.h ||= f.lv * 4;
        f.poly ||= this.world.index[f.campus].surfaces.find(
          (a) => a.id === id,
        )?.poly;
      }
    }

    this.groups = { ...services.groups };
    const nearbyMetro: Record<string, string[]> = services.nearbyMetro;
    for (const site of this.world.sites) {
      if (services.groups.core.includes(site.id)) continue;
      const key = "rail-" + site.id;
      const nearby = nearbyMetro[site.id];
      const near = nearby
        ? nearby.flatMap((name) => {
            const p = stations[name]?.p;
            return p ? [{ name, p }] : [];
          })
        : stationEntries
            .map(([name, { p }]) => ({
              name,
              p,
              d: this.nearestCampus(...p, 1, [site]).distance,
            }))
            .sort((a, b) => a.d - b.d)
            .slice(0, 2);
      this.groups[key] = [site.id];
      this.nearRail[key] = near.map((r) => r.name);
      this.world.extents[key] = bounds([
        ...corners(site.extent),
        ...near.map((r) => r.p),
      ]);
    }
    this.motion = document.createElement("canvas");
    this.motion.className = "motion-map";
    this.motion.hidden = true;
    this.motion.setAttribute("aria-hidden", "true");
    this.frame.insertBefore(this.motion, this.paper);
    this.captions = $("#campus-labels");
    this.context = new ContextMap<CanvasRenderingContext2D>(
      $("#surround"),
      db.district,
    );
    this.context.displayName = districtName;
    const root = document.documentElement;
    this.context.dark = root.dataset.theme === "dark";
    this.themeObserver = new MutationObserver(() => {
      const dark = root.dataset.theme === "dark";
      if (this.context.dark === dark) return;
      this.context.dark = dark;
      this.gpu?.setDark(dark);
      for (const site of this.world.sites) {
        if (!site.tile) continue;
        site.tile = null;
        site.tileRequested = false;
      }
      this.raster = this.detail = null;
      this.request();
    });
    this.themeObserver.observe(root, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    const ctx = this.paper.getContext("2d", { alpha: true });
    if (!ctx) throw Error("Canvas rendering is unavailable");
    this.ctx = ctx;
    this.buildControls();
    bindMapGestures(this, this.events.signal);
    this.resize = new ResizeObserver(() => this.size());
    this.resize.observe(this.frame);
    this.size();
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.events.abort();
    this.clearPreview?.();
    this.resize.disconnect();
    this.themeObserver.disconnect();
    cancelAnimationFrame(this.raf);
    this.stopMotion();
    this.gpu?.dispose();
    this.gpu = null;
  }

  private buildControls() {
    setContent(
      $("#navtools"),
      '<div class="tool-stack">' +
        iBtn("map", "plus", "Plus", t("放大", "Zoom in")) +
        iBtn("map", "minus", "Minus", t("缩小", "Zoom out")) +
        iBtn("map", "fit", "Scan", t("回到当前范围", "Fit to current area")) +
        "</div>" +
        btn(
          "range",
          "all",
          t("全校", "All"),
          "tool overview-tool",
          t("全校概览", "All campuses"),
          'id="overview-tool" hidden',
        ),
    );
  }
  show(
    state: ViewerState,
    ride: CityRide | null | undefined,
    action: ViewerAction = "keep",
  ) {
    this.clearPreview?.();
    this.raster = null;
    if (action !== "keep") this.stopMotion();
    const { campus, selected, mode, layers, filter } = state;
    const site = this.world.index[campus],
      modeChange = mode !== this.mode,
      changed = site !== this.site;
    const oldMode = this.mode,
      oldScope = this.scope,
      previousRoute = this.route;
    this.route = !!ride && state.tab === "bus" && state.stopIdx === null;
    this.routeBounds =
      this.route && ride ? routeExtent(this.db.campuses, ride) : null;
    this.frame.dataset.route = this.route ? "overlay" : ride ? "stop" : "";
    $("#ride-layer").hidden = !ride || state.tab !== "bus";
    this.scope = state.scope || campus;
    this.aedPins = this.resolvePins(state.aedPins ?? []);
    this.wideFilter = state.wideFilter;
    this.venuePin = state.venuePin;

    const priorLevel = this.floor;
    this.floor = state.floor;
    this.newsIds = state.newsIds || new Set();
    this.showNews = state.tab === "news";
    this.newsFilter = state.newsFilter;
    this.selectedStory = state.story;
    const previousSearch = this.frame.dataset.searchPins || "";
    this.searchPins = this.resolvePins(
      state.searchPins || state.storyPins || [],
    );
    this.frame.dataset.searchPins = this.searchPins
      .map((pin) => (pin.story ? "article-" + pin.fid : pin.room || pin.fid))
      .join(",");
    const searchChanged = previousSearch !== this.frame.dataset.searchPins;
    // A new date may remove a stop. Retire the old hit targets synchronously,
    // before the next WebGL frame or a second tap can reuse a stale marker.
    if (searchChanged) {
      this.captionRenderer.clear();
      this.labelRenderer.clearPlaces();
    }
    this.spread = state.story && state.spread;
    this.spreadPoints = this.spread
      ? Array.from(this.newsIds, (id) => this.world.byId.get(id)).filter(
          (feature) => feature !== undefined,
        )
      : [];
    const groups = new Set(this.spreadPoints.map((f) => f.campus));
    this.grouped = this.spreadPoints.length > 1 && groups.size > 1;
    this.spreadBounds = null;
    if (this.spreadPoints.length) {
      const [l, b, r, t] = bounds(this.spreadPoints.map((f) => f.p));
      const pad = Math.min(265, Math.max(105, Math.max(r - l, t - b) * 0.09));
      this.spreadBounds = [l - pad, b - pad, r + pad, t + pad];
    }
    if (this.searchPins.length) {
      const [l, b, r, t] = bounds(this.searchPins.map((pin) => pin.f.p));
      const pad = Math.max(104, Math.min(325, Math.max(r - l, t - b) * 0.1));
      this.spreadBounds = [l - pad, b - pad, r + pad, t + pad];
    }
    this.frame.dataset.storyMap = this.spread || "";
    this.frame.dataset.scope = this.scope;
    const previous = this.f?.id;
    if (previous !== selected) this.userMoved = false;
    this.shuttles = state.shuttles;
    this.transitMarks = state.transitMarks;
    this.alertIds = state.alertIds;
    this.mode = mode;
    this.site = site;
    this.layers = layers;
    this.filter = filter;
    this.ride = ride;
    const roomChanged = this.room !== state.room;
    this.room = state.room;
    this.f = this.world.byId.get(selected);
    const selectedBuilding = hasFloorDimensions(this.f) ? this.f : undefined;
    this.indoorRequested = state.indoorRequested === true;
    const cutting =
      this.indoorRequested && selectedBuilding?.indoor?.[this.floor];
    const wasCut = this.deck;
    const floorChanged =
      previous !== selected || priorLevel !== this.floor || roomChanged;
    if (cutting && wasCut && previous === selected) {
      if (floorChanged) wasCut.select(this.floor, this.room);
    } else if (cutting || wasCut) {
      this.deck?.group.remove();
      this.deck = null;
      if (cutting && selectedBuilding) {
        this.deck = deck(selectedBuilding, site, this.floor, this.room);
        this.frame.append(this.deck.group);
      } else if (wasCut) this.v.tilt = mode === "3d" ? tiltAngle : 0;
    }
    this.frame.dataset.mode = mode;
    this.gl.hidden = mode !== "3d";
    this.paper.hidden = mode !== "2d";
    $("#ranges").hidden = !!ride;
    if (changed || oldScope !== this.scope) this.labelRenderer.invalidate();
    const reset =
      previousRoute !== this.route ||
      searchChanged ||
      action === "initial" ||
      action === "reset" ||
      !oldMode;
    if (reset) {
      this.v.tilt = mode === "3d" ? tiltAngle : 0;
      if (this.transit?.active) {
        this.setRange();
        this.transit.fit(this);
      } else this.fit(!this.route && action === "reset" && oldMode && !this.f);
    } else {
      const refit =
        modeChange &&
        !this.f &&
        Math.abs((this.destination || this.v).zoom / this.fitZoom - 1) < 0.005;
      if (modeChange) this.v.tilt = mode === "3d" ? tiltAngle : 0;
      if (refit) {
        if (this.transit?.active) {
          this.setRange();
          this.transit.fit(this);
        } else this.fit();
      } else this.setRange();
    }
    if (cutting) {
      if (
        !wasCut ||
        previous !== selected ||
        reset ||
        modeChange ||
        priorLevel !== this.floor ||
        (roomChanged && this.v.w < 570)
      ) {
        this.fitFloor(action !== "initial", this.room);
      }
    } else if (
      this.f &&
      (wasCut ||
        action === "focus" ||
        reset ||
        previous !== selected ||
        modeChange)
    )
      this.focus(action === "initial");
    if (mode === "3d" && !this.modelFn) return this.fallback();
    if (mode === "3d" && this.gpu) this.syncSelection();
    this.request();
  }
  private resolvePins(pins: MapSearchPin[]): ResolvedMapPin[] {
    return pins.flatMap((pin) => {
      const f = this.world.byId.get(pin.fid);
      return f ? [{ ...pin, f }] : [];
    });
  }

  fitFloor(animate: boolean, code?: string) {
    const { f, site } = this;
    const plan = f?.indoor?.[this.floor];
    if (!plan || !site || !hasFloorDimensions(f)) return;
    const { w, h } = this.v;
    const pad = this.sidebarWidth();
    const [x, y] = site.origin;
    const [left, bottom, right, top] = bounds(plan.outline);
    const tilt =
      this.mode === "3d" && !this.flatFloor
        ? 0.68
        : this.mode === "3d"
          ? 0.001
          : 0;
    const room = w < 570 && code && plan.rooms[code];
    const zoom = Math.min(
      this.maxZoom,
      room
        ? Math.max(6, this.v.zoom)
        : Math.min(
            Math.max(100, w - pad - 90) / (right - left),
            Math.max(80, h - 158) / ((top - bottom) * Math.cos(tilt)),
          ),
    );
    // Anchor the occupied slab, including its projected elevation, above the
    // surrounding terrain. All floor plan coordinates are campus-local.
    const [u, v] = room
      ? room.center
      : [(left + right) / 2, (top + bottom) / 2];
    this.moveTo(
      {
        cx: x + u - (pad - 48) / (2 * zoom),
        cy:
          y +
          v +
          floorHeight(f, this.floor) * Math.tan(tilt) +
          (room ? 0 : 12) / (zoom * Math.cos(tilt)),
        zoom,
        tilt,
      },
      animate,
      360,
    );
  }
  private async startRenderer() {
    if (this.starting) return;
    this.starting = true;
    try {
      const { CampusRenderer } = await import("@life-ustc/campus-map/gpu");
      if (this.destroyed || this.mode !== "3d") return;
      this.gpu = new CampusRenderer<ShuttleRide>(this.gl, () => {
        if (!this.destroyed) this.fallback();
      });
      this.gpu.setDark(this.context.dark);
      this.syncSelection();
      this.request();
    } catch (error) {
      console.warn("3D unavailable", errorMessage(error));
      if (!this.destroyed) this.fallback();
    } finally {
      this.starting = false;
    }
  }
  private syncSelection() {
    const { gpu, site } = this;
    if (!gpu || !site) return;
    gpu.setShuttles(this.layers.service ? this.shuttles : [], this.world.byId);
    if (this.f && !site.loaded) return;
    gpu.setSelected(
      this.f,
      this.layers.candidates,
      site,
      this.floor,
      this.room,
      !!this.deck,
    );
  }
  private loadVisible(site: ViewerCampus) {
    const { gpu, modelFn } = this;
    if (
      !gpu ||
      !modelFn ||
      site.loading ||
      site.loaded ||
      performance.now() < (site.retryAt ?? 0)
    )
      return;
    site.loading = true;
    gpu
      .loadSite(site, modelFn)
      .then(() => {
        site.loaded = true;
        this.raster = null;
        this.detail = null;
        if (this.destroyed || this.mode !== "3d") return;
        this.syncSelection();
        this.request();
      })
      .catch((error) => {
        if (this.destroyed || this.mode !== "3d") return;
        site.retryAt = performance.now() + 30000;
        console.warn("Campus model unavailable", site.id, errorMessage(error));
        this.request();
      })
      .finally(() => {
        site.loading = false;
      });
  }
  private async loadNearby() {
    if (this.loadingNearby || performance.now() < this.nearbyRetryAt) return;
    this.loadingNearby = true;
    try {
      const detail = await this.db.loadNearby();
      if (this.destroyed) return;
      this.context.setNearby(detail);
      this.raster = null;
      this.request();
    } catch (error) {
      if (this.destroyed) return;
      this.nearbyRetryAt = performance.now() + 30000;
      console.warn("Nearby streets unavailable", errorMessage(error));
    } finally {
      this.loadingNearby = false;
    }
  }
  private loadTile(site: ViewerCampus) {
    if (site.tileRequested || performance.now() < (site.tileRetryAt ?? 0))
      return;
    site.tileRequested = true;
    const image = new Image();
    image.fetchPriority = "low";
    image.src = "/atlas/sites/" + site.id + ".webp";
    image
      .decode()
      .then(() => {
        if (this.destroyed) return;
        site.tile = {
          ...tileFrame(site),
          image: prepareTile(image, this.context.dark),
        };
        this.raster = null;
        if (this.dragging || this.wheelTimer) this.request();
      })
      .catch(() => {
        site.tileRequested = false;
        site.tileRetryAt = performance.now() + 30000;
      });
  }
  size() {
    const v = this.v,
      w = this.frame.clientWidth,
      h = this.frame.clientHeight;
    if (!w || !h || (v.w === w && v.h === h)) return;
    const old = this.fitZoom || 1,
      atFit = Math.abs((this.destination || v).zoom / old - 1) < 0.005;
    this.raster = null;
    v.w = w;
    v.h = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.paper.width = Math.round(w * dpr);
    this.paper.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.site) {
      if (this.transit?.active) {
        this.setRange();
        this.transit.fit(this);
        return;
      }
      if (atFit && !this.f) {
        this.fit(false);
        return;
      }
      this.setRange();
      v.zoom = clamp((this.fitZoom / old) * v.zoom, this.minZoom, this.maxZoom);
      this.request();
    }
  }
  wide() {
    return this.route || Object.hasOwn(this.world.extents, this.scope);
  }
  sidebarWidth() {
    const pane = $("#panel");
    return !pane.hidden && window.innerWidth > 800 && this.v.w > 744
      ? Math.min(pane.offsetWidth + 24, this.v.w * 0.42)
      : 0;
  }
  campusCamera(site: ViewerCampus): CameraTarget {
    const { w, h, tilt } = this.v,
      [l, b, r, t] = site.bounds;
    const margin = w < 570 ? 22 : 60,
      vertical = w < 570 ? 51 : 77;
    return {
      cx: site.mid[0],
      cy: site.mid[1],
      zoom: Math.min(
        Math.max(100, w - margin * 2) / (r - l),
        Math.max(75, h - vertical * 2) / ((t - b) * Math.cos(tilt)),
      ),
    };
  }
  setRange(): CameraTarget {
    const { site } = this;
    const v = this.v,
      rect =
        this.spreadBounds ||
        this.routeBounds ||
        this.world.extents[this.scope] ||
        site?.bounds ||
        this.world.extents.all;
    const pad = this.sidebarWidth();
    const next = fitView(rect, { ...v, w: v.w - pad }, this.wide());
    if (this.route) {
      const [l, b, r, t] = rect,
        side = v.w < 570 ? 47 : 123,
        margin = v.w < 570 ? 155 : 223;
      next.cx = (l + r) / 2 + (v.w < 570 ? 15 : 21) / next.zoom;
      next.cy = (t + b) / 2;
      next.zoom = Math.min(
        Math.max(90, v.w - pad - 2 * side) / (r - l),
        Math.max(54, v.h - margin) / (t - b) / Math.cos(v.tilt),
      );
    }
    next.cx -= (Math.cos(v.theta) * pad) / 2 / next.zoom;
    next.cy -= (Math.sin(v.theta) * pad) / 2 / next.zoom;
    if (site && rect === site.bounds)
      Object.assign(next, this.campusCamera(site));
    this.fitZoom = next.zoom;
    this.baseZoom = Math.min(v.w / 910, v.h / 750);
    this.minZoom = fitView(
      this.world.extents.all,
      { ...v, w: v.w - pad },
      true,
    ).zoom;
    if (this.transit?.active)
      this.minZoom =
        fitView(this.transit.extent, { ...v, w: v.w - pad }, true).zoom * 0.85;
    if (this.route) this.minZoom = Math.min(this.minZoom, next.zoom * 0.71);
    this.maxZoom = Math.max(15, this.baseZoom * 14);
    return next;
  }
  restore(camera: CameraTarget) {
    this.size();
    this.setRange();
    this.moveTo(camera, true);
  }
  fit(animate = false) {
    const to = this.setRange();
    this.moveTo(to, animate);
  }
  moveTo(next: ViewTarget, animate: boolean, duration?: number) {
    this.clearPreview?.();
    this.stopMotion();
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      Object.assign(this.v, next);
      this.request();
      return;
    }
    const initial = { ...this.v };
    const scale = Math.log(next.zoom / initial.zoom);
    const ms = duration ?? Math.min(475, 245 + Math.abs(scale) * 85);
    const start = performance.now();
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.destination = next;
    const ease = (now: number) => {
      const t = clamp((now - start) / ms, 0, 1);
      const e = duration ? 1 - (1 - t) ** 3 : t * t * (3 - 2 * t);
      // Interpolate screen displacement so the point under the cursor stays fixed.
      if (next.tilt != null)
        this.v.tilt = initial.tilt + (next.tilt - initial.tilt) * e;
      this.v.zoom = initial.zoom * Math.exp(scale * e);
      const travel =
        Math.abs(scale) < 1e-6
          ? e
          : Math.expm1(-scale * e) / Math.expm1(-scale);
      for (const k of ["cx", "cy"] as const)
        this.v[k] = initial[k] + (next[k] - initial[k]) * travel;
      if (t < 1) this.transition = requestAnimationFrame(ease);
      else {
        Object.assign(this.v, next);
        this.destination = null;
      }
      this.draw();
    };
    this.transition = requestAnimationFrame(ease);
  }
  focus(initial: boolean) {
    if (!this.f) return;
    const v = this.v,
      f = this.f,
      small = v.w < 620;

    let span = small ? 310 : 440;
    const shape =
      f.kind === "counter"
        ? f.parent
          ? this.world.byId.get(f.parent)?.poly
          : undefined
        : f.poly;
    if (shape) {
      const [a, b, c, d] = bounds(shape.flat(2));
      span = Math.max(
        125,
        Math.min(580, Math.max(c - a, d - b) * (small ? 1.72 : 2.4)),
      );
    }
    if (f.kind === "area") {
      const surface = this.world.index[f.campus].surfaces.find(
        (s) => s.id === f.id,
      );
      if (surface) {
        const [a, b, c, d] = bounds(surface.poly.flat(2));
        span = Math.max(80, Math.max(c - a, d - b) * 1.55);
      }
    }
    if (f.approximate || f.kind === "road") span = small ? 432 : 580;
    if (f.how === "landmark" || f.model === "portal") span = 66;
    if (f.kind === "stop") span = 45;
    if (f.span) span = f.span;
    const goal = Math.min(
      this.maxZoom * 0.91,
      Math.min((v.w - this.sidebarWidth()) * 0.89, v.h * 0.92) / span,
    );
    const zoom = initial
      ? goal
      : Math.max(goal, Math.min(this.maxZoom * 0.95, v.zoom));
    const topPad =
      f.kind === "stop" && this.venuePin
        ? Math.max(25, $("#venue-pin").offsetHeight + 92 - v.h / 2)
        : small
          ? 19
          : 25;
    const af =
      (topPad + (f.h || 0) * 0.68 * Math.sin(v.tilt) * zoom) /
      Math.cos(v.tilt) /
      zoom;
    const off = (this.sidebarWidth() * 0.5) / zoom;
    this.moveTo(
      {
        cx: f.p[0] - Math.sin(v.theta) * af - Math.cos(v.theta) * off,
        cy: f.p[1] + Math.cos(v.theta) * af - Math.sin(v.theta) * off,
        zoom,
      },
      !initial,
    );
  }
  proj(p: Point, h = 0): Point {
    return project(this.v, p, h);
  }
  private offset(x: number, y: number): Point {
    const v = this.v,
      c = Math.cos(v.theta),
      s = Math.sin(v.theta),
      a = x / v.zoom,
      b = y / Math.cos(v.tilt) / v.zoom;
    return [a * c + b * s, a * s - b * c];
  }
  pan(dx: number, dy: number) {
    if (dx || dy) this.userMoved = true;
    this.stopMotion();
    const v = this.v,
      [x, y] = this.offset(dx, dy);
    v.cx -= x;
    v.cy -= y;
    this.constrainCenter(v);
    this.request();
  }
  private constrainCenter<T extends CameraTarget>(v: T): T {
    const ext = this.transit?.active
      ? this.transit.extent
      : this.world.extents.all;
    const [l, b, r, t] = this.routeBounds
      ? bounds([...corners(this.routeBounds), ...corners(ext)])
      : ext;
    v.cx = clamp(v.cx, l - 650, r + 650);
    v.cy = clamp(v.cy, b - 650, t + 650);
    return v;
  }
  private nearestCampus(
    a: number,
    b: number,
    vertical = 1,
    sites = this.world.sites,
  ) {
    let closest: ViewerCampus | undefined;
    let dist = Infinity;
    for (const site of sites) {
      const [l, lo, r, hi] = site.extent;
      if (
        a >= l &&
        a <= r &&
        b >= lo &&
        b <= hi &&
        site.border.some((poly) =>
          poly.reduce(
            (inside, ring) => inside !== insideRing(a, b, ring),
            false,
          ),
        )
      )
        return { site, distance: 0 };
      for (const poly of site.border)
        for (const ring of poly) {
          const d = edgeDistanceSquared(a, b, ring, vertical);
          if (d < dist) {
            dist = d;
            closest = site;
          }
        }
    }
    return { site: closest, distance: Math.sqrt(dist) };
  }
  campusAt(x: number, y: number, sites: ViewerCampus[] = this.world.sites) {
    const v = this.v,
      [dx, dy] = this.offset(x - v.w / 2, y - v.h / 2);
    const { site, distance } = this.nearestCampus(
      v.cx + dx,
      v.cy + dy,
      Math.cos(v.tilt),
      sites,
    );
    return { site, pixels: distance * v.zoom };
  }
  stopMotion() {
    if (this.wheelTimer !== null) clearTimeout(this.wheelTimer);
    this.wheelTimer = null;
    cancelAnimationFrame(this.transition);
    this.destination = null;
  }
  // The point under (x,y) follows the gesture's centroid even at a zoom limit.
  anchored(
    camera: CameraTarget,
    factor: number,
    x: number,
    y: number,
    dx = 0,
    dy = 0,
  ): CameraTarget {
    const zoom = clamp(camera.zoom * factor, this.minZoom, this.maxZoom);
    const shift = 1 / camera.zoom - 1 / zoom;
    return this.constrainCenter({
      cx: camera.cx + (x - this.v.w / 2) * shift - dx / zoom,
      cy:
        camera.cy -
        ((y - this.v.h / 2) * shift - dy / zoom) / Math.cos(this.v.tilt),
      zoom,
    });
  }
  wheel(e: WheelEvent, x: number, y: number) {
    if (
      this.inputs.size ||
      !e.deltaY ||
      (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 2)
    )
      return;
    const scale =
      e.deltaMode === 1 ? 17 : e.deltaMode === 2 ? this.v.h : e.ctrlKey ? 5 : 1;
    const delta = clamp(e.deltaY * scale, -220, 220);
    const next = this.anchored(this.v, Math.exp(-delta * 0.0017), x, y);
    if (next.zoom === this.v.zoom && !this.destination) return;
    this.userMoved = true;
    this.moveTo(next, false);
    // Input updates the camera immediately. The timer only restores full detail.
    this.wheelTimer = setTimeout(() => {
      this.wheelTimer = null;
      this.request();
    }, 110);
  }
  zoom(
    factor: number,
    x = (this.v.w + this.sidebarWidth()) / 2,
    y = this.v.h / 2,
  ) {
    const camera = this.destination || this.v;
    const target = this.anchored(camera, factor, x, y);
    if (target.zoom === camera.zoom) return;
    this.userMoved = true;
    this.moveTo(target, true, 180);
  }
  ctrl(key: string) {
    if (key === "plus" || key === "minus")
      this.zoom(key === "plus" ? 1.46 : 1 / 1.46);
    if (key === "fit" || key === "focus") this.userMoved = true;
    if (key === "fit") {
      if (this.deck) this.fitFloor(true);
      else if (this.transit?.active) this.transit.fit(this);
      else this.fit();
    }
    if (key === "focus") this.focus(false);
    this.request();
  }
  request() {
    if (this.destroyed) return;
    if (!this.destination && !this.raf)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.draw();
      });
  }
  controlsInside(container: HTMLElement): Bounds[] {
    const bounds = container.getBoundingClientRect();
    const blocked: Bounds[] = [];
    for (const element of $$(
      "#search-dock,#mapview .floatbar > *,#mapview #navtools > *,#mapview .attribution > *,#panel",
    )) {
      const r = element.getBoundingClientRect();
      if (
        r.width &&
        r.height &&
        r.right > bounds.left &&
        r.left < bounds.right &&
        r.top < bounds.bottom &&
        r.bottom > bounds.top
      )
        blocked.push([
          r.left - bounds.left - 2,
          r.top - bounds.top - 2,
          r.right - bounds.left + 2,
          r.bottom - bounds.top + 2,
        ]);
    }
    return blocked;
  }
  // One bounded, padded backing store for the moving scene. Text and hit
  // targets stay separate so zooming never scales their fonts or tap areas.
  private drawMotion(
    flat: boolean,
    distant: boolean,
    detail: SceneFrame | null,
  ) {
    const v = this.v;
    const last = this.raster;
    if (
      last &&
      last.tilt === v.tilt &&
      last.flat === flat &&
      last.distant === distant &&
      last.detail === detail
    ) {
      const rect = placement(v, last);
      if (
        rect.k >= 0.84 &&
        rect.k <= 1.2 &&
        rect.x <= 0 &&
        rect.y <= 0 &&
        rect.x + rect.w >= v.w &&
        rect.y + rect.h >= v.h
      ) {
        this.motion.style.transform = transform(rect);
        return;
      }
    }
    const padX = clamp(Math.ceil(v.w * 0.2), 120, 160);
    const padY = clamp(Math.ceil(v.h * 0.2), 120, 160);
    const w = v.w + 2 * padX,
      h = v.h + 2 * padY;
    const camera = { ...v, w, h };
    const proj = (p: Point) => project(camera, p);
    const sites = visibleSites(this.world.sites, camera, proj);
    this.raster = { ...camera, flat, distant, detail };
    this.motion.style.transform = transform(placement(v, camera));
    this.context.paint(w, h, proj, v.zoom, [], !distant, true, this.motion);
    const c = this.motion.getContext("2d");
    if (!c) return;
    this.transit?.paintTracks(camera, c);
    // A new campus at the edge can use paper until its model arrives.
    for (const site of sites)
      if (flat || !site.loaded) this.paperRenderer.draw(site, c, camera);
    if (flat) return;
    if (this.deck) {
      // Campus previews contain a roof. Render the actual open floor across
      // the padded camera instead, keeping the GPU buffer at viewport size.
      this.gpu?.draw(camera, sites, true, v);
      return;
    }
    // Fill only what the last full-detail WebGL image doesn't cover.
    if (detail) {
      const rect = placement(camera, detail);
      c.save();
      c.beginPath();
      c.rect(0, 0, w, h);
      c.rect(rect.x, rect.y, rect.w, rect.h);
      c.clip("evenodd");
    }
    for (const site of sites) {
      if (!site.loaded) continue;
      const { tile } = site;
      if (!tile) {
        // A first drag can start before the 3D preview tiles have decoded.
        this.paperRenderer.draw(site, c, camera);
        continue;
      }
      const rect = placement(camera, tile);
      c.drawImage(tile.image, rect.x, rect.y, rect.w, rect.h);
    }
    if (detail) c.restore();
  }
  private shiftLabels(value: string) {
    this.labels.style.transform = value;
    this.captions.style.transform = value;
    if (this.transit) this.transit.canvas.style.transform = value;
  }
  draw() {
    if (!this.site || !this.v.w || !this.v.h) return;
    const v = this.v;
    const moving = !!(this.destination || this.wheelTimer || this.dragging);
    const traces = this.f?.path;
    const path =
      traces
        ?.map(
          (line) =>
            "M" +
            line
              .map((p) =>
                this.proj(p)
                  .map((n) => n.toFixed(1))
                  .join(","),
              )
              .join("L"),
        )
        .join("") || "";
    if (this.tracePath !== path) {
      this.tracePath = path;
      $("#streettrace path").setAttribute("d", path);
    }
    const visible = visibleSites(this.world.sites, v, (p) => this.proj(p));
    const ids = visible.map((s) => s.id).join(",");
    if (this.frame.dataset.visible !== ids) this.frame.dataset.visible = ids;
    this.visible = visible;
    this.smallSites = new Set(
      visible
        .filter(
          (s) =>
            v.zoom <
            this.campusCamera(s).zoom *
              (this.smallSites?.has(s.id) ? 0.94 : 0.83),
        )
        .map((s) => s.id),
    );
    const distant = v.zoom < Math.min(0.3, v.w / 1950);
    // At city scale a campus spans just a few dozen pixels.
    const overview =
      (v.zoom < 0.12 || visible.length === this.world.sites.length) &&
      !this.deck;
    if (this.mode === "3d" && !overview && visible.length && !this.gpu)
      this.startRenderer();
    let flat = this.mode === "2d" || overview || !this.gpu;
    if (!flat) {
      // Queue low-priority previews after the visible models are ready. The
      // overview, indoor views (including pending floor plans) and data saver
      // don't need speculative tiles.
      const previews =
        !this.indoorRequested &&
        !this.layers.candidates &&
        (moving || !dataSaver());
      for (const site of visible) {
        if (!moving || this.deck || this.layers.candidates)
          this.loadVisible(site);
        if (site.loaded && previews) this.loadTile(site);
      }
      flat = !visible.some((site) => site.loaded);
    }
    if (this.gl.hidden !== flat) this.gl.hidden = flat;
    const paperSites = flat ? visible : visible.filter((site) => !site.loaded);
    if (this.paper.hidden !== !paperSites.length)
      this.paper.hidden = !paperSites.length;
    const gpu = this.gpu;
    const floorMotion =
      !!this.deck &&
      moving &&
      !this.destination &&
      (flat ||
        (gpu?.section &&
          gpu.section.buildingId === this.f?.id &&
          !gpu.transitioning &&
          gpu.section.progress === +this.floor));
    const reusable =
      moving &&
      (!this.deck || floorMotion) &&
      !this.layers.candidates &&
      !this.f?.rampLine &&
      (flat || floorMotion || v.tilt === tiltAngle);
    const detail =
      reusable &&
      !flat &&
      !this.deck &&
      this.detail &&
      this.detail.selection === this.gpu?.focusId &&
      this.detail.fleet === gpu?.fleetKey &&
      this.detail.tilt === v.tilt &&
      (this.f ||
        (v.zoom >= this.detail.zoom * 0.7 &&
          v.zoom <= this.detail.zoom * 1.6)) &&
      this.detail.w === v.w &&
      this.detail.h === v.h
        ? this.detail
        : null;
    const cached =
      reusable &&
      (flat ||
        floorMotion ||
        !!detail ||
        visible.every((s) => !s.loaded || s.tile));
    if (this.motion.hidden === cached) {
      this.motion.hidden = !cached;
      this.frame.classList.toggle("motion-render", cached);
    }
    if (this.context.needsNearby(v.zoom)) void this.loadNearby();
    if (cached) this.drawMotion(flat, distant, detail);
    else this.raster = null;
    const movingFloor = cached && !flat && floorMotion && this.raster;
    this.frame.classList.toggle("motion-detail", !!detail || !!movingFloor);
    this.gl.style.transform = movingFloor
      ? this.motion.style.transform +
        " scale(" +
        movingFloor.w / v.w +
        "," +
        movingFloor.h / v.h +
        ")"
      : detail
        ? transform(placement(v, detail))
        : "";

    // Move the label planes together for short pans. Periodically lay them
    // out again so newly exposed streets acquire labels. Always settle before a tap.
    const canShift =
      cached &&
      !this.ride &&
      !this.venuePin &&
      !this.transit?.active &&
      !traces;
    const origin = this.raster?.labels;
    if (canShift && origin && v.zoom === origin.zoom) {
      const rect = placement(v, origin);
      if (
        Math.abs(rect.x) <= Math.min(128, v.w / 3) &&
        Math.abs(rect.y) <= Math.min(128, v.h / 3)
      ) {
        this.shiftLabels(transform(rect));
        if (this.deck) this.drawFloor(flat);
        return;
      }
    }
    if (this.labels.style.transform) this.shiftLabels("");
    if (canShift && this.raster) this.raster.labels = { ...v };

    const exclude = this.captionRenderer.draw(
      this.route ||
        this.transit?.feeder ||
        (this.transit?.active && !this.transit.name && v.zoom < 0.035)
        ? []
        : visible,
      distant,
    );
    if (this.ride && !$("#ride-layer").hidden) {
      const reserved = this.controlsInside(this.frame);
      const output = cityMap(
        this.db.campuses,
        v.w,
        v.h,
        this.ride,
        (p) => this.proj(p),
        reserved,
        !this.route,
      );
      if ($("#ride-layer").innerHTML !== output)
        setContent($("#ride-layer"), output);
    }
    if (!cached) {
      const rects = visible.map((s) =>
        bounds(corners(s.extent).map((p) => this.proj(p))),
      );
      this.context.paint(
        v.w,
        v.h,
        (p) => this.proj(p),
        v.zoom,
        [...exclude, ...rects],
        !distant,
        moving,
      );
      this.transit?.paintTracks(v, this.context.c);
      if (paperSites.length) {
        this.ctx.clearRect(0, 0, v.w, v.h);
        for (const site of paperSites)
          this.paperRenderer.draw(site, this.ctx, v);
      }
      if (!flat && gpu) {
        gpu.draw(v, visible, moving);
        this.detail =
          !gpu.hoverGroup && !this.layers.candidates && !this.deck
            ? { ...v, selection: gpu.focusId, fleet: gpu.fleetKey }
            : null;
      }
    }
    if (this.f?.rampLine && this.f.path) {
      const c = this.context.c;
      c.save();
      c.beginPath();
      c.setLineDash([6, 4]);
      c.strokeStyle = this.context.dark ? "#88bcbb" : "#507779";
      c.lineWidth = 3;
      this.f.path[0].forEach((p, i) => {
        const [x, y] = this.proj(p);
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      });
      c.stroke();
      c.restore();
    }
    const floorTransitioning = !flat && this.gpu?.transitioning;
    if (this.deck && this.f?.poly) {
      const z = this.drawFloor(flat);
      const [a, b, r, t] = bounds(
        this.f.poly.flat(2).map((p) => this.proj(p, z)),
      );
      exclude.push([a - 3, b - 3, r + 3, t + 3]);
    }
    if (floorTransitioning) this.request();
    this.transit?.prepareExits(this, exclude, moving);
    if (
      (this.transit?.active && !this.transit.name) ||
      this.searchPins.length
    ) {
      this.labelRenderer.clearPlaces();
    } else this.labelRenderer.drawLabels(exclude, distant);
    this.transit?.paint(this, moving, exclude);
    const m =
      [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000]
        .filter((m) => m * v.zoom <= (v.w < 520 ? 69 : 92))
        .at(-1) || 1;
    const scale = $("#scale");
    scale.style.width = m * v.zoom + "px";
    if (this.scaleValue !== m) {
      scale.textContent = m >= 1000 ? m / 1000 + " km" : m + " m";
      this.scaleValue = m;
    }
    const zoom = v.zoom.toFixed(4);
    if (this.frame.dataset.zoom !== zoom) this.frame.dataset.zoom = zoom;
    Object.assign(this.frame.dataset, {
      campus: this.site.id,
      focus: this.f?.id || "",
      floor: this.floor || "",
    });
  }
  private drawFloor(flat: boolean): number {
    const { f, deck } = this;
    if (!deck || !hasFloorDimensions(f)) return 0;
    const z = floorHeight(f, this.floor);
    const section = flat ? null : this.gpu?.section;
    const ready = section?.buildingId === f.id;
    deck.group.classList.toggle("paper-plan", !ready);
    deck.draw(this, z, ready ? section.progress : +this.floor);
    return z;
  }
  hit(x: number, y: number): string | ShuttleRide | null {
    if (!this.paper.hidden) {
      for (const site of this.visible) {
        if (!this.gl.hidden && site.loaded) continue;
        const [dx, dy] = this.offset(x - this.v.w / 2, y - this.v.h / 2);
        for (const walk of site.architecture?.walks || []) {
          const a = this.v.cx + dx - site.origin[0],
            b = this.v.cy + dy - site.origin[1];
          if (
            edgeDistanceSquared(a, b, walk.points, 1, false) <
            (walk.width / 2) ** 2
          )
            return walk.owner ?? null;
        }
      }
    }
    if (!this.gl.hidden && this.gpu) {
      const id = this.gpu.pick(x, y);
      if (id)
        return typeof id === "string" && this.world.byId.get(id)?.anonymous
          ? null
          : id;
      if (this.v.zoom > 0.17) {
        for (const site of this.visible) {
          const [dx, dy] = this.offset(x - this.v.w / 2, y - this.v.h / 2),
            a = this.v.cx + dx,
            b = this.v.cy + dy;
          const plaza = site.features.find(
            (f) =>
              f.openSpace &&
              f.kind === "site" &&
              f.poly?.some(([ring]) => insideRing(a, b, ring)),
          );
          if (plaza) return plaza.id;
        }
        if (this.paper.hidden) return null;
      }
    }
    const f = [...this.world.features].reverse();
    for (const q of f) {
      if (
        (!this.gl.hidden && this.world.index[q.campus]?.loaded) ||
        q.anonymous ||
        !q.poly ||
        (q.kind === "candidate" && !this.layers.candidates)
      )
        continue;
      for (const poly of q.poly) {
        makePoly(this.ctx, poly, (p) => this.proj(p));
        const k = Math.min(window.devicePixelRatio || 1, 2);
        if (this.ctx.isPointInPath(x * k, y * k, "evenodd")) return q.id;
      }
    }
    return null;
  }
}
