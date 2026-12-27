import {
  bounds,
  ContextMap,
  campusesInFrame,
  campusLayout,
  corners,
  fitView,
  intersects,
  roofBox,
  roofName,
  tileFrame,
  tiltAngle,
  visibleSites,
} from "@life-ustc/campus-map";
import network from "../data/network.json";
import services from "../data/services.json";
import { cityMap, routeExtent } from "./city.js";
import { setContent } from "./content.js";
import { feederHubs } from "./feeders.js";
import { deck } from "./indoor.js";
import {
  $,
  $$,
  btn,
  campusFull,
  catColor,
  catIcon,
  esc,
  iBtn,
  icon,
  labelOf,
  matchesCategory,
  placeTitle,
  shortName,
} from "./ui.js";
import policy from "./venue-data.js";

const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const pt = (e, r) => [e.clientX - r.left, e.clientY - r.top];
const geometryRank = [
  "grass",
  "paved",
  "court",
  "water",
  "pitch",
  "track",
  "line",
];
const strongOrder = policy.labelPriority;
const labelRank = (f) =>
  f.kind === "stop"
    ? 950
    : f.kind === "road"
      ? 560
      : f.publicStop
        ? feederHubs.has(f.id)
          ? 949
          : 939
        : strongOrder.includes(f.id)
          ? 930 - strongOrder.indexOf(f.id)
          : f.cat === "gate" &&
              !f.limit &&
              f.kind !== "door" &&
              f.name !== "未命名门点"
            ? 837
            : f.kind === "door"
              ? 145
              : f.cat === "class"
                ? 802
                : f.cat === "library"
                  ? 775
                  : f.cat === "food"
                    ? 770
                    : ["sport", "clinic", "culture"].includes(f.cat)
                      ? 725
                      : f.cat === "service"
                        ? 610
                        : f.kind === "building"
                          ? f.anonymous
                            ? 0
                            : 480
                          : 230;
function insideRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a)
      inside = !inside;
  }
  return inside;
}
function edgeDistanceSquared(x, y, ring, vertical, closed = true) {
  let best = Infinity;
  for (
    let i = closed ? 0 : 1, j = closed ? ring.length - 1 : 0;
    i < ring.length;
    j = i++
  ) {
    const [a, b] = ring[j],
      [c, d] = ring[i];
    const dx = c - a,
      dy = (d - b) * vertical,
      u = x - a,
      v = (y - b) * vertical;
    const t = clamp((u * dx + v * dy) / (dx * dx + dy * dy || 1), 0, 1);
    best = Math.min(best, (u - t * dx) ** 2 + (v - t * dy) ** 2);
  }
  return best;
}
function makePoly(ctx, poly, proj) {
  ctx.beginPath();
  for (const ring of poly) {
    for (let j = 0; j < ring.length; j++) {
      const q = proj(ring[j]);
      if (!j) ctx.moveTo(...q);
      else ctx.lineTo(...q);
    }
    ctx.closePath();
  }
}
export class Viewer {
  constructor(db, modelFn, select, fallback, onView, openCampus) {
    this.db = db;
    this.modelFn = modelFn;
    this.select = select;
    this.fallback = fallback;
    this.onView = onView;
    this.openCampus = openCampus;
    this.frame = $("#mapview");
    this.paper = $("#paper");
    this.gl = $("#scene");
    this.labels = $("#labels");
    this.world = campusesInFrame(db.campuses, services.groups);
    this.roofBounds = new WeakMap();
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
    this.nearRail = {};
    const stations = Object.entries(network.stations);
    for (const site of this.world.sites) {
      if (services.groups.core.includes(site.id)) continue;
      const key = "rail-" + site.id;
      const nearby = services.nearbyMetro[site.id];
      const near = nearby
        ? nearby.map((name) => ({ name, p: network.stations[name].p }))
        : stations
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
    this.context = new ContextMap($("#surround"), db.district);
    this.ctx = this.paper.getContext("2d", { alpha: true });
    this.v = { w: 0, h: 0, cx: 0, cy: 0, zoom: 1, theta: 0, tilt: 0.58 };
    this.reset = true;
    this.raf = 0;
    this.inputs = new Map();
    this.gpu = null;
    this.layers = {
      labels: true,
      gates: true,
      service: true,
      candidates: false,
    };
    this.buildControls();
    this.bind();
    this.resize = new ResizeObserver(() => this.size());
    this.resize.observe(this.frame);
    this.size();
  }
  buildControls() {
    setContent(
      $("#navtools"),
      '<div class="tool-stack">' +
        iBtn("map", "plus", "Plus", "放大") +
        iBtn("map", "minus", "Minus", "缩小") +
        iBtn("map", "fit", "Scan", "回到当前范围") +
        "</div>",
    );
  }
  show(state, ride, action = "keep") {
    this.clearPreview?.();
    clearTimeout(this.snapTimer);
    this.zoomOrigin = null;
    if (action !== "keep") {
      this.returnSite = null;
      this.intent = null;
      this.wheelState = null;
    }
    const { campus, selected, mode, layers, filter } = state;
    const site = this.world.index[campus],
      modeChange = mode !== this.mode,
      changed = site !== this.site;
    const oldMode = this.mode,
      oldScope = this.scope,
      previousRoute = this.route;
    this.route = !!ride && state.tab === "bus" && state.stopIdx === null;
    this.routeBounds = this.route ? routeExtent(this.db.campuses, ride) : null;
    this.frame.dataset.route = this.route ? "overlay" : ride ? "stop" : "";
    $("#ride-layer").hidden = !ride || state.tab !== "bus";
    this.scope = state.scope || campus;
    this.aedPins = (state.aedPins || [])
      .map((pin) => ({ ...pin, f: this.world.byId.get(pin.fid) }))
      .filter((pin) => pin.f);
    this.wideFilter = state.wideFilter;
    this.venuePin = state.venuePin;

    const priorLevel = this.floor;
    this.floor = state.floor;
    this.newsIds = state.newsIds || new Set();
    this.showNews = state.tab === "news";
    this.newsFilter = state.newsFilter;
    this.selectedStory = state.story;
    const previousSearch = this.frame.dataset.searchPins || "";
    this.searchPins = (state.searchPins || state.storyPins || [])
      .map((pin) => ({ ...pin, f: this.world.byId.get(pin.fid) }))
      .filter((pin) => pin.f);
    this.frame.dataset.searchPins = this.searchPins
      .map((pin) => (pin.story ? "article-" + pin.fid : pin.room || pin.fid))
      .join(",");
    const searchChanged = previousSearch !== this.frame.dataset.searchPins;
    // A new date may remove a stop. Retire the old hit targets synchronously,
    // before the next WebGL frame or a second tap can reuse a stale marker.
    if (searchChanged) {
      this.captions.replaceChildren();
      this.lastNames = "";
      this.labels.replaceChildren();
      this.labelCache = null;
    }
    this.spread = state.story && state.spread;
    this.spreadPoints = this.spread
      ? Array.from(this.newsIds, (id) => this.world.byId.get(id))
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
    this.room = state.room;
    this.f = this.world.byId.get(selected);
    const cutting = state.indoor && this.f?.indoor?.[this.floor],
      wasCut = this.deck;
    this.deck?.group.remove();
    this.deck = null;
    if (cutting) {
      this.deck = deck(this.f, site, this.floor, this.room);
      this.frame.append(this.deck.group);
    } else if (wasCut) this.v.tilt = mode === "3d" ? tiltAngle : 0;
    this.frame.dataset.mode = mode;
    this.gl.hidden = mode !== "3d";
    this.paper.hidden = mode !== "2d";
    $("#ranges").hidden = !!ride;
    if (changed || oldScope !== this.scope) this.labelCache = null;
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
      const v = this.v,
        pad = this.sidebarWidth(),
        [l, b, r, t] = bounds(this.f.poly.flat(2));
      const zoom = Math.min(
        this.maxZoom,
        (v.w - pad - 78) / (r - l),
        (v.h - 155) / (t - b),
      );
      const room = this.f.indoor[this.floor].rooms[this.room],
        tilt = mode === "3d" ? 0.001 : 0;
      if (room && v.w < 570) {
        const [x, y] = site.origin,
          k = Math.max(6, wasCut ? v.zoom : zoom);
        this.moveTo(
          {
            cx: x + room.center[0] + 20 / k,
            cy: y + room.center[1],
            zoom: k,
            tilt,
          },
          action !== "initial",
          420,
        );
      } else if (
        !wasCut ||
        previous !== selected ||
        reset ||
        (priorLevel !== this.floor && v.w < 570)
      ) {
        this.moveTo(
          {
            cx: (l + r) / 2 - (pad - 42) / 2 / zoom,
            cy: (t + b) / 2 + 16 / zoom,
            zoom,
            tilt,
          },
          action !== "initial",
          520,
        );
      } else if (!this.destination) v.tilt = tilt;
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
  async startRenderer() {
    if (this.starting) return;
    this.starting = true;
    try {
      const { CampusRenderer } = await import("@life-ustc/campus-map/gpu");
      if (this.destroyed || this.mode !== "3d") return;
      this.gpu = new CampusRenderer(this.gl, () => {
        if (!this.destroyed) this.fallback();
      });
      this.syncSelection();
      this.request();
    } catch (error) {
      console.warn("3D unavailable", error.message);
      if (!this.destroyed) this.fallback();
    } finally {
      this.starting = false;
    }
  }
  syncSelection() {
    this.gpu.setShuttles(
      this.layers.service ? this.shuttles : [],
      this.world.byId,
    );
    if (this.f && !this.site.loaded) return;
    this.gpu.setSelected(
      this.f,
      this.layers.candidates,
      this.site,
      this.floor,
      this.room,
      !!this.deck,
    );
  }
  loadVisible(site) {
    if (site.loading || site.loaded || performance.now() < site.retryAt) return;
    site.loading = true;
    this.gpu
      .loadSite(site, this.modelFn)
      .then(() => {
        site.loaded = true;
        if (this.destroyed || this.mode !== "3d") return;
        this.syncSelection();
        this.request();
      })
      .catch((error) => {
        if (this.destroyed || this.mode !== "3d") return;
        site.retryAt = performance.now() + 30000;
        console.warn("Campus model unavailable", site.id, error.message);
        this.request();
      })
      .finally(() => {
        site.loading = false;
      });
  }
  async loadNearby() {
    if (this.loadingNearby || performance.now() < this.nearbyRetryAt) return;
    this.loadingNearby = true;
    try {
      const detail = await this.db.loadNearby();
      if (this.destroyed) return;
      this.context.setNearby(detail);
      this.request();
    } catch (error) {
      if (this.destroyed) return;
      this.nearbyRetryAt = performance.now() + 30000;
      console.warn("Nearby streets unavailable", error.message);
    } finally {
      this.loadingNearby = false;
    }
  }
  loadTile(site) {
    if (site.tileRequested) return;
    site.tileRequested = true;
    const image = new Image();
    image.src = "/atlas/sites/" + site.id + ".webp";
    image
      .decode()
      .then(() => {
        site.tile = { ...tileFrame(site), image };
      })
      .catch(() => {});
  }
  size() {
    const v = this.v,
      w = this.frame.clientWidth,
      h = this.frame.clientHeight;
    if (!w || !h || (v.w === w && v.h === h)) return;
    const old = this.fitZoom || 1,
      atFit = Math.abs((this.destination || v).zoom / old - 1) < 0.005;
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
  campusCamera(site) {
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
  setRange() {
    const v = this.v,
      rect =
        this.spreadBounds ||
        this.routeBounds ||
        this.world.extents[this.scope] ||
        this.site.bounds;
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
    if (rect === this.site.bounds)
      Object.assign(next, this.campusCamera(this.site));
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
  restore(camera) {
    this.size();
    this.setRange();
    this.moveTo(camera, true);
  }
  fit(animate = false) {
    const to = this.setRange();
    this.moveTo(to, animate);
  }
  moveTo(next, animate, duration) {
    this.clearPreview?.();
    cancelAnimationFrame(this.transition);
    this.destination = null;
    const initial = { ...this.v };
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      Object.assign(this.v, next);
      this.request();
      return;
    }
    const scale = Math.log(next.zoom / initial.zoom);
    const ms = duration ?? Math.min(475, 245 + Math.abs(scale) * 85);
    const start = performance.now();
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.destination = next;
    const ease = (now) => {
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
      for (const k of ["cx", "cy"])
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
  focus(initial) {
    if (!this.f) return;
    const v = this.v,
      f = this.f,
      small = v.w < 620;

    let span = small ? 310 : 440;
    const shape =
      f.kind === "counter" ? this.world.byId.get(f.parent)?.poly : f.poly;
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
  proj([x, y], h = 0) {
    const v = this.v;
    return [
      v.w / 2 + (x - v.cx) * v.zoom,
      v.h / 2 + ((v.cy - y) * Math.cos(v.tilt) - h * Math.sin(v.tilt)) * v.zoom,
    ];
  }
  offset(x, y) {
    const v = this.v,
      c = Math.cos(v.theta),
      s = Math.sin(v.theta),
      a = x / v.zoom,
      b = y / Math.cos(v.tilt) / v.zoom;
    return [a * c + b * s, a * s - b * c];
  }
  pan(dx, dy) {
    if (dx || dy) this.userMoved = true;
    this.intent = null;
    this.returnSite = null;
    this.zoomOrigin = null;
    this.wheelState = null;
    clearTimeout(this.snapTimer);
    cancelAnimationFrame(this.transition);
    this.destination = null;
    const v = this.v,
      [x, y] = this.offset(dx, dy);
    v.cx -= x;
    v.cy -= y;
    const ext = this.transit?.active
      ? this.transit.extent
      : this.world.extents.all;
    const [l, b, r, t] = this.route
      ? bounds([...corners(this.routeBounds), ...corners(ext)])
      : ext;
    v.cx = clamp(v.cx, l - 650, r + 650);
    v.cy = clamp(v.cy, b - 650, t + 650);
    this.request();
  }
  nearestCampus(a, b, vertical = 1, sites = this.world.sites) {
    let closest,
      dist = Infinity;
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
  campusAt(x, y, sites) {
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
  zoomSite(x, y, label) {
    const members = this.groups[this.scope];
    const sites = this.world.sites.filter(
      (s) => !members || members.includes(s.id),
    );
    const saved = sites.find((s) => s.id === this.returnSite);
    if (x == null && saved) return { site: saved };
    const v = this.v,
      px = x ?? (v.w + this.sidebarWidth()) / 2,
      py = y ?? v.h / 2;
    const hit = this.campusTags?.find(
      ({ rect: [l, t, r, b] }) => px >= l && px <= r && py >= t && py <= b,
    );
    const explicit = sites.find((s) => s.id === (label || hit?.id));
    if (explicit) return { site: explicit };
    const { site, pixels } = this.campusAt(px, py, sites);
    return {
      site,
      far: x != null && pixels > clamp(Math.min(v.w, v.h) * 0.16, 52, 112),
    };
  }
  zoomStart(zoom, x, y, label, touch) {
    const previous = this.intent;
    const age = previous ? performance.now() - previous.time : Infinity;
    const tolerance = (touch ? 32 : 22) * clamp((1250 - age) / 600, 0.4, 1);
    if (
      x != null &&
      age < 1250 &&
      Math.hypot(previous.x - x, previous.y - y) < tolerance
    )
      return { zoom, x: previous.x, y: previous.y, site: previous.site };
    return { zoom, x, y, ...this.zoomSite(x, y, label) };
  }
  levels(site) {
    const v = this.v,
      pad = this.sidebarWidth(),
      groups = this.groups;
    const scopes = [
      [site.id, site.bounds],
      ...Object.entries(this.world.extents).filter(
        ([key]) => key === "all" || groups[key]?.includes(site.id),
      ),
    ];
    return scopes
      .map(([key, rect]) => {
        if (key === site.id) return { key, target: this.campusCamera(site) };
        const target = fitView(rect, { ...v, w: v.w - pad }, true);
        target.cx -= pad / 2 / target.zoom;
        return { key, target };
      })
      .sort((a, b) => b.target.zoom - a.target.zoom);
  }
  snap(origin, button = false) {
    this.zoomOrigin = null;
    this.request();
    if (
      this.deck ||
      this.route ||
      this.spreadBounds ||
      this.transit?.active ||
      this.searchPins.length ||
      this.ride
    )
      return false;
    const previous = origin.zoom,
      current = (this.destination || this.v).zoom;
    const inward = current > previous;
    if (inward && this.f) return false;
    if ((inward && origin.far) || Math.abs(current / previous - 1) < 0.035)
      return false;
    const anchored = Math.abs(previous / this.fitZoom - 1) < 0.05;
    const site = (anchored && this.world.index[this.scope]) || origin.site;
    const levels = this.levels(site);
    const index = levels.findIndex((l) => l.key === this.scope);
    let next;
    if (anchored && index >= 0) next = levels[index + (inward ? -1 : 1)];
    else {
      const candidates = levels.filter((l) =>
        inward
          ? l.target.zoom > previous * 1.03
          : l.target.zoom < previous * 0.97,
      );
      const distance = (l) => Math.abs(Math.log(l.target.zoom / current));
      next = candidates.sort((a, b) => distance(a) - distance(b))[0];
      if (next && distance(next) > Math.log(button ? 1.9 : 1.55)) return false;
    }
    if (!next) return false;
    this.intent =
      origin.x != null && inward
        ? { site, x: origin.x, y: origin.y, time: performance.now() }
        : null;
    this.returnSite = site.id;
    this.scope = next.key;
    this.frame.dataset.scope = next.key;
    this.onView?.(next.key);
    this.moveTo(next.target, true);
    return true;
  }
  wheel(e, x, y) {
    if (this.inputs.size) return;
    const scale =
      e.deltaMode === 1 ? 17 : e.deltaMode === 2 ? this.v.h : e.ctrlKey ? 5 : 1;
    if (
      !e.deltaY ||
      (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 2)
    )
      return;
    const delta = clamp(e.deltaY * scale, -220, 220),
      now = performance.now();
    let w = this.wheelState;
    if (!w || Math.hypot(x - w.x, y - w.y) > 32)
      w = this.wheelState = { pending: 0, x, y };
    if (now - w.time > 115) w.pending = 0;
    w.time = now;
    const active = this.zoomOrigin;
    const reversing = active && Math.sign(delta) !== w.direction;
    const settling = !active && (this.destination || now - w.snap < 330);
    if (settling && Math.abs(delta) < 32 && Math.abs(delta) < w.last * 0.95) {
      w.last = Math.abs(delta);
      w.pending = 0;
      return;
    }
    w.last = Math.abs(delta);
    if (active && !reversing) w.pending = 0;
    w.pending += delta;
    const threshold = settling ? 48 : reversing ? 32 : active ? 0 : 24;
    if (Math.abs(w.pending) < threshold) return;
    const amount = w.pending;
    w.pending = 0;
    w.direction = Math.sign(amount);
    this.zoom(
      Math.exp(-amount * 0.0017),
      x,
      y,
      false,
      e.target.closest(".district-tag")?.dataset.v,
    );
    const origin = this.zoomOrigin;
    this.snapTimer = setTimeout(() => {
      if (this.snap(origin)) w.snap = performance.now();
    }, 80);
  }
  zoom(factor, x, y, button = false, label) {
    clearTimeout(this.snapTimer);
    if (button) {
      this.wheelState = null;
      this.zoomOrigin = null;
    }
    const v = this.v,
      camera = this.destination || v;
    const origin =
      this.zoomOrigin ?? this.zoomStart(camera.zoom, x, y, label, false);
    if (!button) {
      x = origin.x;
      y = origin.y;
    }
    const zoom = clamp(camera.zoom * factor, this.minZoom, this.maxZoom);
    if (zoom !== camera.zoom) this.userMoved = true;
    const dx =
        (x ?? (v.w + (this.wide() ? this.sidebarWidth() : 0)) / 2) - v.w / 2,
      dy = (y ?? v.h / 2) - v.h / 2;
    const shift = 1 / camera.zoom - 1 / zoom;
    const target = {
      cx: camera.cx + dx * shift,
      cy: camera.cy - (dy * shift) / Math.cos(v.tilt),
      zoom,
    };
    if (button) {
      this.destination = target;
      if (!this.snap(origin, true)) this.moveTo(target, true);
      return;
    }
    this.zoomOrigin = origin;
    this.moveTo(target, true, 150);
  }
  ctrl(key) {
    clearTimeout(this.snapTimer);
    this.zoomOrigin = null;
    this.wheelState = null;
    if (key === "plus" || key === "minus")
      this.zoom(key === "plus" ? 1.46 : 1 / 1.46, undefined, undefined, true);
    if (key === "fit" || key === "focus") this.userMoved = true;
    if (key === "fit")
      this.transit?.active ? this.transit.fit(this) : this.fit();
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
  controlsInside(container) {
    const bounds = container.getBoundingClientRect(),
      blocked = [];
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
  drawTiles(visible, c, detail) {
    const stamp = (tile) => {
      const k = this.v.zoom / tile.zoom,
        [x, y] = this.proj([tile.cx, tile.cy]);
      const w = tile.w * k,
        h = tile.h * k;
      return [x - w / 2, y - h / 2, w, h];
    };
    // The projection is fixed. Reuse the last full-detail viewport, filling only
    // newly exposed margins from the per-campus layers.
    if (detail) {
      const rect = stamp(detail);
      this.gl.style.transform =
        "translate3d(" +
        rect[0] +
        "px," +
        rect[1] +
        "px,0) scale(" +
        this.v.zoom / detail.zoom +
        ")";
      if (
        rect[0] <= 0 &&
        rect[1] <= 0 &&
        rect[0] + rect[2] >= this.v.w &&
        rect[1] + rect[3] >= this.v.h
      )
        return;
      c.save();
      c.beginPath();
      c.rect(0, 0, this.v.w, this.v.h);
      c.rect(...rect);
      c.clip("evenodd");
    }
    for (const { tile } of visible) c.drawImage(tile.image, ...stamp(tile));
    if (detail) c.restore();
  }
  draw() {
    if (!this.site || !this.v.w || !this.v.h) return;
    const v = this.v;
    const moving = !!(this.destination || this.zoomOrigin || this.dragging);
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
    const exclude = this.drawCampuses(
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
    // At city scale a campus spans just a few dozen pixels.
    const overview =
      (v.zoom < 0.12 || visible.length === this.world.sites.length) &&
      !this.deck;
    if (this.mode === "3d" && !overview && visible.length && !this.gpu)
      this.startRenderer();
    let flat = this.mode === "2d" || overview || !this.gpu;
    if (!flat) {
      for (const site of visible) {
        if (!moving || this.deck || this.layers.candidates)
          this.loadVisible(site);
        else if (site.loaded) this.loadTile(site);
      }
      flat = !visible.some((site) => site.loaded);
    }
    this.gl.hidden = flat;
    const paperSites = flat ? visible : visible.filter((site) => !site.loaded);
    this.paper.hidden = !paperSites.length;
    const cached =
      moving &&
      !this.deck &&
      !this.layers.candidates &&
      (flat || visible.every((s) => s.tile));
    if (this.motion.hidden === cached) {
      this.motion.hidden = !cached;
      this.frame.classList.toggle("motion-render", cached);
    }
    const detail =
      cached &&
      !flat &&
      this.detail &&
      this.detail.selection === this.gpu?.focusId &&
      this.detail.w === v.w &&
      this.detail.h === v.h
        ? this.detail
        : null;
    this.frame.classList.toggle("motion-detail", !!detail);
    if (!detail && this.gl.style.transform) this.gl.style.transform = "";
    const surface = cached ? this.motion : null;
    const rects = cached
      ? []
      : visible.map((s) => bounds(corners(s.extent).map((p) => this.proj(p))));

    if (this.context.needsNearby(v.zoom)) void this.loadNearby();
    this.context.paint(
      v.w,
      v.h,
      (p) => this.proj(p),
      v.zoom,
      [...exclude, ...rects],
      !distant,
      moving,
      surface,
    );
    this.transit?.paintTracks(
      this,
      surface?.getContext("2d") || this.context.c,
    );
    if (paperSites.length) {
      const ctx = cached ? surface.getContext("2d") : this.ctx;
      if (!cached) ctx.clearRect(0, 0, v.w, v.h);
      for (const site of paperSites) this.drawPaper(site, ctx);
    }
    if (!flat && cached) {
      this.drawTiles(visible, surface.getContext("2d"), detail);
    } else if (!flat) {
      this.gpu.draw(v, visible, moving);
      this.detail =
        this.f || v.zoom >= 1.25 ? { ...v, selection: this.gpu.focusId } : null;
    }
    if (this.f?.rampLine && this.f.path) {
      const c = surface?.getContext("2d") || this.context.c;
      c.save();
      c.beginPath();
      c.setLineDash([6, 4]);
      c.strokeStyle = "#507779";
      c.lineWidth = 3;
      this.f.path[0].forEach((p, i) => {
        const [x, y] = this.proj(p);
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      });
      c.stroke();
      c.restore();
    }
    if (this.deck) {
      const z = (this.f.h / this.f.lv) * +this.floor + 0.4;
      this.deck.draw(
        this,
        z,
        this.gpu?.transitioning ? this.gpu.section.progress : +this.floor,
      );
      const [a, b, r, t] = bounds(
        this.f.poly.flat(2).map((p) => this.proj(p, z)),
      );
      exclude.push([a - 3, b - 3, r + 3, t + 3]);
    }
    if (this.gpu?.transitioning) this.request();
    this.transit?.prepareExits(this, exclude, moving);
    if (
      (this.transit?.active && !this.transit.name) ||
      this.searchPins.length
    ) {
      this.labels.replaceChildren();
      this.labelCache = null;
    } else this.drawLabels(exclude, distant);
    this.transit?.paint(this, moving, exclude, detail ? null : surface);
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
    Object.assign(this.frame.dataset, {
      campus: this.site.id,
      focus: this.f?.id || "",
      visible: visible.map((s) => s.id).join(","),
      zoom: v.zoom.toFixed(4),
      floor: this.floor || "",
    });
  }
  drawCampuses(visible, far) {
    const { w, h, zoom } = this.v,
      small = w < 570;
    const used = [
      [
        0,
        0,
        this.route ? (small ? 192 : 227) : small ? 157 : 186,
        small ? 50 : 72,
      ],
      [w - (small ? 63 : 100), 0, w, small ? 51 : 72],
      [0, h - (small ? 28 : 41), w, h],
      [
        w - (small ? 52 : 70),
        h / 2 - (small ? 108 : 159),
        w,
        h / 2 + (small ? 108 : 159),
      ],
      [
        w / 2 - (small ? 95 : 148),
        h - (small ? 67 : 103),
        w / 2 + (small ? 95 : 148),
        h,
      ],
    ];
    if (!this.searchPins.length && !this.spread && !visible.length) {
      this.campusTags = [];
      if (this.lastNames) {
        this.captions.replaceChildren();
        this.lastNames = "";
      }
      return used;
    }
    if (this.sidebarWidth() || this.searchPins.length) {
      const box = this.frame.getBoundingClientRect();
      for (const el of $$(
        "#panel,#search-dock,#mapview .floatbar > *,#mapview #ranges",
      )) {
        const r = el.getBoundingClientRect();
        if (r.width && r.height)
          used.push([
            r.left - box.left - 6,
            r.top - box.top - 6,
            r.right - box.left + 6,
            r.bottom - box.top + 6,
          ]);
      }
    }
    if (this.transit?.name) {
      const [x, y] = this.proj(this.transit.position());
      used.push([x - 76, y - 38, x + 76, y + 18]);
    }
    const anchors = [];
    let dots = "";
    for (const pin of this.aedPins.length ? this.aedPins : this.searchPins) {
      const [x, y] = this.proj(pin.f.p, pin.f.h || 0);
      if (x < 0 || y < 0 || x > w || y > h) continue;
      if (pin.aed && zoom < 0.6) {
        dots += btn(
          "aed-focus",
          pin.fid,
          "",
          "aed-dot",
          pin.label,
          'style="left:' + x + "px;top:" + y + 'px"',
        );
        continue;
      }
      const key = pin.f.campus;
      const previous =
        pin.board && this.scope === "all" && anchors.find((a) => a.id === key);
      if (previous) {
        previous.pin = { ...previous.pin, group: key };
        previous.extra.push([x, y]);
        previous.label =
          shortName[key] + " · " + (previous.extra.length + 1) + " 处";
        previous.width = small ? 85 : 101;
        continue;
      }
      const width =
        Math.ceil(
          [...pin.label].reduce(
            (sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 1 : 0.6),
            0,
          ) * (small ? 12 : 13),
        ) + (small ? 16 : 24);
      anchors.push({ x, y, label: pin.label, id: key, pin, width, extra: [] });
    }
    // An article can span a campus cluster. At regional zoom one callout per
    // campus owns the points, with a separate drill-down for close buildings.
    if (!this.searchPins.length && !this.aedPins.length && this.layers.labels)
      for (const s of visible) {
        if (
          (this.spread && !this.grouped) ||
          (this.grouped && !this.spreadPoints.some((f) => f.campus === s.id))
        )
          continue;
        if (
          !this.spread &&
          !far &&
          !this.smallSites.has(s.id) &&
          !this.transit?.name &&
          zoom > Math.min(0.66, w / 1000)
        )
          continue;
        const members = this.spreadPoints.filter((f) => f.campus === s.id);
        const pt = members.length
          ? members
              .map((f) => this.proj(f.p))
              .reduce(
                (p, q) => [
                  p[0] + q[0] / members.length,
                  p[1] + q[1] / members.length,
                ],
                [0, 0],
              )
          : this.proj(s.mid);
        if (pt[0] < 0 || pt[0] > w || pt[1] < 0 || pt[1] > h) continue;
        const count =
          (this.wideFilter || this.showNews) && !this.selectedStory
            ? s.features.filter((f) =>
                (this.wideFilter || this.newsIds).has(f.id),
              ).length
            : 0;
        const badge = members.length || count;
        const label =
          (small ? shortName[s.id] : campusFull[s.id]) +
          (badge && !small ? " · " + badge : "");
        anchors.push({ x: pt[0], y: pt[1], label, id: s.id });
      }
    let layout = campusLayout(anchors, w, h, used);
    if (anchors[0]?.pin?.aed)
      layout = layout.filter((a) => {
        if (a.cost < 2400) return true;
        dots += btn(
          "place",
          a.pin.fid,
          "",
          "aed-dot",
          a.pin.label,
          'style="left:' + a.x + "px;top:" + a.y + 'px"',
        );
        return false;
      });
    this.campusTags = layout;
    let lines = "",
      names = "";
    if (this.spread && !this.searchPins.length && this.layers.labels)
      for (const item of this.spreadPoints) {
        const [x, y] = this.proj(item.p, item.h || 0);
        const size = this.grouped ? 3.3 : 5;
        lines +=
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="' +
          size +
          '" fill="#bc622e" stroke="white" stroke-width="1.5"/>';
      }
    for (const {
      x,
      y,
      bx,
      by,
      rect,
      width,
      height,
      label,
      id,
      pin,
      extra,
    } of layout) {
      const focus = this.site.id === id && !this.wide();
      lines +=
        '<path d="M' +
        x +
        "," +
        y +
        "L" +
        bx +
        "," +
        by +
        '" fill="none" stroke="#23695f" stroke-width="1.3"/><circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="' +
        (small ? 3.6 : 4.6) +
        '" fill="#0b7768" stroke="white" stroke-width="1.7"/>';
      if (extra?.length)
        for (const [px, py] of extra) {
          lines +=
            '<path d="M' +
            px +
            "," +
            py +
            "L" +
            bx +
            "," +
            by +
            '" fill="none" stroke="#23695f" stroke-width="1.1"/><circle cx="' +
            px +
            '" cy="' +
            py +
            '" r="3.7" fill="#0b7768" stroke="white" stroke-width="1.4"/>';
        }
      const action = pin
        ? pin.story
          ? "story-point"
          : pin.group
            ? "board-area"
            : pin.room
              ? "room"
              : "place"
        : this.spread
          ? "story-spread"
          : this.wideFilter
            ? "narrow"
            : "campus";
      names += btn(
        action,
        pin ? pin.group || pin.room || pin.fid : id,
        esc(label),
        "district-tag" +
          (pin
            ? pin.story
              ? " article-tag"
              : pin.aed
                ? " search-tag aed-tag"
                : " search-tag"
            : focus
              ? " hot"
              : ""),
        pin ? "查看" + (pin.full || label) : campusFull[id] + "，放大查看",
        'style="left:' +
          rect[0] +
          "px;top:" +
          rect[1] +
          "px;width:" +
          width +
          "px;height:" +
          height +
          'px"',
      );
      used.push(rect);
    }
    const code =
      dots +
      (names || lines
        ? '<svg width="100%" height="100%" aria-hidden="true">' +
          lines +
          "</svg>" +
          names
        : "");
    if (code !== this.lastNames) {
      setContent(this.captions, code);
      this.lastNames = code;
    }
    return used;
  }
  drawPaper(s, c = this.ctx) {
    const v = this.v,
      style = this.db.style;
    // Include the outline of a selected polygon even at the edge of a tilted view.
    const halfWidth = (v.w / 2 + 12) / v.zoom,
      halfHeight = (v.h / 2 + 12) / (v.zoom * Math.cos(v.tilt));
    const frame = [
      v.cx - halfWidth,
      v.cy - halfHeight,
      v.cx + halfWidth,
      v.cy + halfHeight,
    ];
    c.save();
    c.translate(v.w / 2, v.h / 2);
    c.scale(v.zoom, -v.zoom * Math.cos(v.tilt));
    c.translate(-v.cx, -v.cy);
    this.paths ??= new WeakMap();
    const pathOf = (key, lines, closed, margin = 0) => {
      let entry = this.paths.get(key);
      if (!entry) {
        entry = { rect: bounds(lines[0]) };
        this.paths.set(key, entry);
      }
      if (!intersects(entry.rect, frame, margin)) return;
      if (!entry.path) {
        const path = new Path2D();
        for (const line of lines) {
          for (let j = 0; j < line.length; j++) {
            if (j) path.lineTo(...line[j]);
            else path.moveTo(...line[j]);
          }
          if (closed) path.closePath();
        }
        entry.path = path;
      }
      return entry.path;
    };
    const shape = (geom, fill, stroke, width) => {
      for (const poly of geom) {
        const path = pathOf(poly, poly, true);
        if (!path) continue;
        c.fillStyle = fill;
        c.fill(path, "evenodd");
        if (stroke) {
          c.lineWidth = width / v.zoom;
          c.strokeStyle = stroke;
          c.stroke(path);
        }
      }
    };
    shape(s.border, "#dfebe4", "#8bb4aa", 1.15);
    s.paperSurfaces ??= geometryRank.flatMap((typ) =>
      s.surfaces.filter((f) => f.type === typ),
    );
    for (const f of s.paperSurfaces) {
      const typ = f.type;
      const selected = this.f?.id === f.id;
      shape(
        f.poly,
        selected ? "#f9c38d" : "#" + style[typ],
        selected ? "#cf6123" : typ === "pitch" ? "#edf8ef" : null,
        selected ? 2 : 0.9,
      );
    }
    if (s.roads.length || s.architecture?.walks?.length) {
      c.lineCap = "round";
      c.lineJoin = "round";
    }
    for (const r of s.roads) {
      const path = pathOf(r, [r.pts], false, r.w / 2);
      if (!path) continue;
      c.lineWidth = Math.max(r.w, 1 / v.zoom);
      c.strokeStyle = "#" + style[r.type];
      c.stroke(path);
    }
    s.paperWalks ??= (s.architecture?.walks || []).map((walk) => ({
      ...walk,
      points: walk.points.map(([x, y]) => [x + s.origin[0], y + s.origin[1]]),
    }));
    for (const walk of s.paperWalks) {
      const path = pathOf(walk, [walk.points], false, (walk.width + 1) / 2);
      if (!path) continue;
      c.lineWidth = walk.width + 1;
      c.strokeStyle = "#829994";
      c.stroke(path);
      c.lineWidth = walk.width;
      c.strokeStyle =
        this.f?.id === walk.owner
          ? "#e89754"
          : walk.green
            ? "#b4ce9d"
            : "#f1e9d8";
      c.stroke(path);
    }
    for (const f of s.features) {
      if (!f.poly || (f.kind === "candidate" && !this.layers.candidates))
        continue;
      const selected =
        (this.f?.id === f.id && !this.f.approximate) ||
        this.f?.parent === f.id ||
        !!this.f?.parts?.includes(f.id);
      if (f.kind === "candidate") c.setLineDash([4 / v.zoom, 3 / v.zoom]);
      shape(
        f.poly,
        selected
          ? "#f7ac6b"
          : f.kind === "candidate"
            ? "#f3dfae"
            : f.kind === "walkway"
              ? "#92bdb3"
              : "#" + style[f.cat],
        selected ? "#c85f1e" : f.kind === "candidate" ? "#b68c4c" : "#8caaa3",
        selected ? 2 : 1,
      );
      if (f.kind === "candidate") c.setLineDash([]);
    }
    c.restore();
  }

  drawStreet(f, label, w, h, blocked, visible, used) {
    const width = Math.ceil(this.ctx.measureText(label).width) + 8;
    const options = [];
    const previous = this.buttons.get(f.id)?._street;
    for (const path of f.path || []) {
      const pts = path.map((p) => this.proj(p, 0));
      let start = 0;
      for (let i = 1; i < pts.length; i++) {
        const [x, y] = pts[start],
          [u, v] = pts[i],
          dx = u - x,
          dy = v - y,
          len = Math.hypot(dx, dy);
        if (!len) continue;
        if (i + 1 < pts.length) {
          const [a, b] = pts[i + 1];
          if (
            Math.abs((a - x) * dy - (b - y) * dx) / Math.hypot(a - x, b - y) <
            2.5 * this.v.zoom
          )
            continue;
        }
        start = i;
        const angle = Math.atan2(dy, dx) + (dx < 0 ? Math.PI : 0);
        const rx = (width * Math.abs(dx) + 16 * Math.abs(dy)) / (2 * len),
          ry = (width * Math.abs(dy) + 16 * Math.abs(dx)) / (2 * len);
        let lo = width / 2 / len,
          hi = 1 - lo;
        for (const [p, d, min, max] of [
          [x, dx, rx + 5, w - rx - 5],
          [y, dy, ry + 5, h - ry - 5],
        ]) {
          if (!d) {
            if (p < min || p > max) hi = -1;
            continue;
          }
          const a = (min - p) / d,
            b = (max - p) / d;
          lo = Math.max(lo, Math.min(a, b));
          hi = Math.min(hi, Math.max(a, b));
        }
        if (lo > hi) continue;
        const offer = (t, keep = false) => {
          if (t < lo || t > hi) return;
          const cx = x + t * dx,
            cy = y + t * dy;
          const rect = [cx - rx, cy - ry, cx + rx, cy + ry];
          const edge = Math.min(rect[0], rect[1], w - rect[2], h - rect[3]);
          const score =
            Math.hypot(cx - w / 2, cy - h / 2) + (edge < 22 ? 200 : 0);
          options.push({
            cx,
            cy,
            angle,
            rect,
            score: keep && edge > 12 ? -1 : score,
            path,
            i,
            t,
          });
        };
        if (previous && previous.path === path && previous.i === i)
          offer(previous.t, true);
        const spacing = 32 / len;
        for (let t = Math.ceil(lo / spacing) * spacing; t <= hi; t += spacing)
          offer(t);
        offer((lo + hi) / 2);
      }
    }
    const best = options
      .sort((a, b) => a.score - b.score)
      .find(
        ({ rect: r }) =>
          !blocked.some(
            ([l, t, x, y]) =>
              l < r[2] + 3 && x > r[0] - 3 && t < r[3] + 3 && y > r[1] - 3,
          ),
      );
    if (!best) return;
    let el = this.buttons.get(f.id);
    if (!el) {
      el = document.createElement("button");
      el.className = "street-name";
      el.dataset.do = "place";
      el.dataset.v = f.id;
      el.textContent = label;
      el.title = f.name;
      this.buttons.set(f.id, el);
      this.labels.append(el);
    }
    if (
      !el.hidden &&
      previous &&
      (previous.path !== best.path ||
        previous.i !== best.i ||
        previous.t !== best.t) &&
      Math.hypot(best.cx - previous.cx, best.cy - previous.cy) > 70 &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140 });
    }
    el._street = best;
    const vertical = Math.abs(Math.sin(best.angle)) > 0.78;
    el.style.writingMode = vertical ? "vertical-rl" : "horizontal-tb";
    const rotation = vertical
      ? best.angle - (Math.sign(Math.sin(best.angle)) * Math.PI) / 2
      : best.angle;
    el.hidden = false;
    el.style.transform =
      "translate(" +
      best.cx +
      "px," +
      best.cy +
      "px) translate(-50%,-50%) rotate(" +
      rotation +
      "rad)";
    used.push(best.rect);
    visible.add(f.id);
  }
  drawLabels(exclude, far) {
    const { w, h, zoom, tilt } = this.v,
      s = this.site,
      layers = this.layers,
      small = w < 540;
    const sig = [
      this.spread,
      this.scope,
      this.route,
      Array.from(this.newsIds).join("/"),
      this.showNews,
      this.selectedStory,
      this.newsFilter,
      s.id,
      this.f?.id,
      this.room,
      this.filter,
      !!this.ride,
      ...this.transitMarks.entries(),
      ...this.alertIds,
      ...Object.values(layers),
    ].join(":");
    if (this.labelCache !== sig) {
      this.labelCache = sig;
      this.labels.replaceChildren();
      this.candidates = this.world.features
        .filter((f) => {
          if (f.hidden || (f.anonymous && f.kind === "area")) return false;
          // Route overlays draw their own stops. The local stop view also
          // needs its selected alighting marker.
          if (f.dropOnly && !(this.ride && !this.route && f.id === this.f?.id))
            return false;
          if (f.id === this.f?.id) return true;
          if (!layers.labels || (this.route && this.transitMarks.has(f.id)))
            return false;
          if (this.showNews) return !this.grouped && this.newsIds.has(f.id);
          if (
            f.name === "公共卫生间" ||
            (f.parent &&
              f.kind !== "poi" &&
              this.filter === "all" &&
              !f.publicStop &&
              !this.transitMarks.has(f.id))
          )
            return false;
          if (
            f.archived ||
            (f.parent &&
              this.world.byId.get(f.parent)?.restaurants &&
              this.filter !== "food")
          )
            return false;
          if (this.wideFilter) return this.wideFilter.has(f.id);
          if (this.filter === "bus")
            return layers.service && this.transitMarks.has(f.id);
          if (f.kind === "stop" && !this.transitMarks.has(f.id)) return false;
          if (f.kind === "candidate") return false;

          if (
            (f.cat === "gate" && !layers.gates) ||
            (f.cat === "bus" && !layers.service)
          )
            return false;
          if (f.limit && f.cat === "gate" && this.filter !== "gate")
            return false;
          if (f.anonymous && !f.match) return false;
          if (
            this.filter &&
            this.filter !== "all" &&
            !matchesCategory(f, this.filter)
          )
            return false;
          return !!f.name;
        })
        .map((f) => ({
          f,
          roof: f.kind === "building" && f.poly ? roofName(labelOf(f)) : "",
          rank:
            this.f?.id === f.id
              ? 9999
              : f.parent && this.filter === "all"
                ? 200
                : this.filter === "shop" && f.campus === s.id
                  ? /超市|便利店/.test(f.name)
                    ? 900
                    : 800
                  : this.alertIds.has(f.id)
                    ? 973
                    : labelRank(f),
        }))
        .sort((a, b) => b.rank - a.rank);
      this.buttons = new Map();
    }
    this.widths ??= new Map();
    const ctx = this.ctx;
    ctx.font =
      "600 " +
      (small ? 11 : 12) +
      'px "Noto Sans CJK SC", "PingFang SC", sans-serif';
    const used = [],
      visible = new Set();
    const roofs = [];
    if (zoom >= 0.55)
      for (const site of this.visible)
        for (const f of site.features) {
          if (f.kind !== "building" || !f.poly) continue;
          const [x, y] = this.proj(f.p, f.h);
          if (
            x < -120 * zoom ||
            x > w + 120 * zoom ||
            y < -120 * zoom ||
            y > h + 120 * zoom
          )
            continue;
          for (const [ring] of f.poly) {
            if (!this.roofBounds.has(ring))
              this.roofBounds.set(ring, bounds(ring));
            const [left, bottom, right, top] = this.roofBounds.get(ring);
            const [l, t] = this.proj([left, top], f.h);
            const [r, b] = this.proj([right, bottom], f.h);
            roofs.push([l, Math.min(t, b), r, Math.max(t, b)]);
          }
        }
    const contentH = h < 360;
    const block = [
      [0, 0, Math.min(256, w - 65), small ? 53 : 77],
      [w - 166, 0, w, small ? 63 : 72],
      [
        w - (small ? 56 : 70),
        Math.max(50, h * 0.5 - 170),
        w,
        Math.min(h - 15, h * 0.5 + 170),
      ],
      [0, h - (small ? 27 : 40), w, h],
    ];
    block.push(...exclude, ...(this.transit?.stationSpace || []));
    if (this.venuePin && this.f) {
      const card = $("#venue-pin"),
        [x, y] = this.proj(
          this.f.p,
          (this.f.h || 0) + (this.f.kind === "zone" ? 13 : 0),
        );
      card.classList.toggle("stop-pin", this.f.kind === "stop");
      const cw = card.offsetWidth,
        ch = card.offsetHeight;
      const lower = y - ch - 22 < (h < 320 ? 37 : 53) && y + ch + 24 < h;
      const linear = ["walkway", "road"].includes(this.f.kind);
      card.classList.toggle("linear", linear);
      const py = linear
        ? Math.max(8, h - ch - 36)
        : lower
          ? y + 22
          : Math.max(6, y - ch - 22);
      const toolbar = $("#navtools").getBoundingClientRect(),
        frame = this.frame.getBoundingClientRect();
      const right =
        toolbar.width &&
        toolbar.top - frame.top < py + ch + 6 &&
        toolbar.bottom - frame.top > py - 6
          ? toolbar.left - frame.left
          : w;
      const shift = this.f.parking
        ? Math.sign(this.f.parking[0][0]) * Math.max(0, cw / 2 - 11)
        : 0;
      const px = linear
        ? small
          ? (w - cw) / 2
          : 16
        : clamp(x - cw / 2 - shift, 8, Math.max(8, right - cw - 9));
      card.classList.toggle("below", lower);
      card.style.setProperty("--tip-x", x - px - 1 + "px");
      card.style.transform =
        "translate3d(" + Math.round(px) + "px," + Math.round(py) + "px,0)";
      card.style.visibility =
        !linear && (x < 0 || x > w || y < 0 || y > h) ? "hidden" : "visible";
      block.push([px - 8, py - 6, px + cw + 8, py + ch + 22]);
    }
    const campusScale = new Map(
      this.visible.map((site) => [site.id, this.campusCamera(site).zoom]),
    );
    for (const { f, rank, roof } of this.candidates) {
      const chosen = rank === 9999;
      const prior = this.buttons.get(f.id);
      const existing = prior && !prior.hidden;
      const visibilityZoom = zoom * (existing ? 1.075 : 1);
      if (chosen && this.deck) continue;
      if (chosen && this.venuePin && f.kind !== "road") continue;
      const filter = this.showNews || (this.filter && this.filter !== "all");
      const nearby = f.publicStop && this.scope.startsWith("rail-");
      if (!nearby && !chosen && (far || (this.route && zoom < 0.42)) && !filter)
        continue;
      if (!nearby && !chosen && !filter && this.smallSites.has(f.campus))
        continue;
      if (!chosen && zoom < 0.1 && !this.spread) continue;
      if (!chosen && !filter) {
        // Buildings claim space first. Tenants are available in the building
        // card at any scale, and independently at storefront scale or via filters.
        if (
          f.kind === "poi" &&
          (f.parent || matchesCategory(f, "shop")) &&
          !f.publicStop &&
          !this.transitMarks.has(f.id) &&
          visibilityZoom < 4
        )
          continue;
        const scale =
          visibilityZoom / (campusScale.get(f.campus) || this.baseZoom);
        const local =
          f.external ||
          (f.publicStop && !feederHubs.has(f.id)) ||
          f.kind === "door";
        const minor =
          (f.kind === "building" && rank < 700) || f.kind === "road";
        const house = roof.endsWith("#");
        if (!this.transitMarks.has(f.id) && !nearby) {
          if (
            (house && visibilityZoom < 1.48) ||
            (local && visibilityZoom < 1.25)
          )
            continue;
          if (minor && scale < 1.3 && visibilityZoom < 1.35) continue;
          if (rank < 500 && scale < 1.65 && visibilityZoom < 1.25) continue;
        }
        if (
          f.kind === "building" ||
          f.kind === "road" ||
          f.external ||
          f.openSpace
        ) {
          if (f.kind === "road" && visibilityZoom < 0.65) continue;
          if (f.name === "未命名建筑" || f.name === "运动场地") continue;
        } else {
          if (!nearby && f.publicStop && zoom < 0.32 && this.scope !== f.campus)
            continue;
          if (f.name === "公共卫生间" && zoom < 3) continue;
          if (
            (rank < 160 || f.kind === "door") &&
            visibilityZoom < this.baseZoom * 3.65
          )
            continue;
          if (rank < 400 && visibilityZoom < this.baseZoom * 1.35) continue;
          if (f.name === "运动场地" || f.name === "未命名门点") continue;
          if (
            f.kind === "passage" &&
            visibilityZoom < this.baseZoom * 1.07 &&
            !(layers.service && this.transitMarks.has(f.id))
          )
            continue;
        }
      }
      if (f.kind === "road" && f.path) {
        this.drawStreet(
          f,
          labelOf(f),
          w,
          h,
          block.concat(used, roofs),
          visible,
          used,
        );
        continue;
      }
      let [x, y] = this.proj(f.p, (f.h || 0) + (f.kind === "zone" ? 13 : 0));
      if (x < 0 || x > w || y < 0 || y > h) continue;
      const riding =
        layers.service &&
        this.transitMarks.has(f.id) &&
        !(filter && this.filter !== "bus");
      const markerCat = f.publicStop ? "publicStop" : riding ? "bus" : f.cat;
      const rooftop =
        !!roof && !riding && !(chosen && (this.room || this.floor));
      let label = rooftop
        ? roof
        : chosen && this.room
          ? this.room
          : riding
            ? this.transitMarks.get(f.id)
            : labelOf(f);
      if (chosen && !this.room && this.floor) label += " · " + this.floor + "F";
      if (f.kind === "door" && !chosen)
        label = filter ? f.name.slice(0, 12) : "入口";
      if (!rooftop && label.length > 14) label = label.slice(0, 13) + "…";
      const detailed =
        chosen ||
        ["publicStop", "bus", "clinic", "gate", "library", "food"].includes(
          markerCat,
        ) ||
        filter;
      let height = rooftop
        ? small
          ? 13
          : 14
        : chosen
          ? 34
          : detailed
            ? 24
            : 20;
      const sizeKey = (small ? "s" : "l") + label;
      if (!this.widths.has(sizeKey))
        this.widths.set(sizeKey, Math.ceil(ctx.measureText(label).width));
      let wid = rooftop
        ? this.widths.get(sizeKey) + 3
        : Math.min(
            w - 18,
            this.widths.get(sizeKey) + (chosen ? 51 : detailed ? 33 : 12),
          );
      let fontSize = small ? 11 : 12,
        angle = 0;
      if (rooftop) {
        const box = roofBox(f, wid, height);
        const fit = existing ? 1 : 0.96;
        if (!box) continue;
        // Project the roof axis, then bound all four text corners in roof space.
        const t = Math.cos(tilt),
          c = Math.cos(box.angle),
          s = Math.sin(box.angle);
        angle = Math.atan2(-s * t, c);
        const length = Math.hypot(c, s * t),
          skew = Math.abs(c * s * (1 / t - t)) / length;
        const capacity = () =>
          Math.min(
            (box.width * zoom) / (wid / length + height * skew),
            (box.height * zoom * t) / (height * length),
          );
        const room = capacity();
        if (room * fit < 1) {
          if (rank < 700 || room * fit < 10 / fontSize) continue;
          wid = Math.ceil((wid * 10) / fontSize);
          height = 12;
          fontSize = 10;
          if (capacity() < 1) continue;
        }
        [x, y] = this.proj(box.center, this.mode === "3d" ? f.h : 0);
        const dx =
          (wid * Math.abs(Math.cos(angle)) +
            height * Math.abs(Math.sin(angle))) /
          2;
        if (x < dx + 4 || x > w - dx - 4) continue;
      }
      const XX = x - wid / 2;
      let xx = rooftop ? XX : clamp(XX, 5, w - 5 - wid);
      if (!chosen && Math.abs(xx - XX) > wid * 0.28) continue;
      let yy = y - height - (chosen ? 21 : 6);
      let below = false,
        lift = 0,
        rect;
      const pad = (rooftop ? 1.5 : zoom < 1.3 ? 9 : 3) + (existing ? 0 : 1.5);
      const clash = ([a, b, c, d]) =>
        rect[0] < c + pad &&
        rect[2] > a - pad &&
        rect[1] < d + pad &&
        rect[3] > b - pad;
      const positions = rooftop ? [0] : chosen ? [yy < 52 ? -1 : 0] : [0];
      if (!chosen && !rooftop) {
        if (f.parent || this.filter === "shop") positions.push(-1, 12, 24);
        if (rank >= 880 || f.external) positions.push(10, 21, 34);
        if (f.publicStop || f.kind === "building" || yy < 52)
          positions.push(-1);
        if (existing && positions.includes(prior._anchor))
          positions.unshift(prior._anchor);
      }
      const anchor = positions.find((pos) => {
        below = pos === -1;
        lift = Math.max(0, pos);
        yy = rooftop
          ? y - height / 2
          : below
            ? y + (chosen ? 18 : 6)
            : y - height - (chosen ? 21 : 6) - lift;
        rect = [xx, yy, xx + wid, yy + height + (below || rooftop ? 0 : 5)];
        if (rooftop) {
          const c = Math.abs(Math.cos(angle)),
            s = Math.abs(Math.sin(angle));
          const dx = (wid * c + height * s) / 2,
            dy = (wid * s + height * c) / 2;
          rect = [x - dx, y - dy, x + dx, y + dy];
        }
        return (
          (chosen && !rooftop) ||
          (rect[1] >= 7 &&
            rect[3] <= h - 18 &&
            !used.some(clash) &&
            !block.some(clash))
        );
      });
      const compactStop = anchor == null && f.publicStop && !chosen;
      if (anchor == null) {
        if (!compactStop) continue;
        wid = height = 14;
        xx = x - wid / 2;
        yy = y - height / 2;
        rect = [xx, yy, xx + wid, yy + height];
        if (block.some(clash)) continue;
        below = false;
        lift = 0;
      }
      if (chosen && !rooftop && yy < 5) yy = 6;
      if (chosen && !rooftop && yy + height > h - 18) yy = y - height - 17;
      let button = this.buttons.get(f.id);
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "map-place";
        button.dataset.do = this.selectedStory
          ? "story-point"
          : riding && f.kind !== "stop"
            ? "boarding-pin"
            : "place";
        button.dataset.v = f.id;
        button.title =
          (riding ? label + " · 乘车位置参考" : placeTitle(f)) +
          (this.alertIds.has(f.id) ? " · 有当期通知" : "") +
          (f.kind === "passage" ? "（通道候选）" : "");
        button.setAttribute("aria-label", button.title);
        button.style.setProperty("--tone", catColor(markerCat));
        this.labels.append(button);
        this.buttons.set(f.id, button);
      }
      button._anchor = anchor;
      if (rooftop) button.style.fontSize = fontSize + "px";
      if (button.hidden) button.hidden = false;
      const className =
        "map-place" +
        (this.alertIds.has(f.id) ? " has-news" : "") +
        (rooftop
          ? " roof-name"
          : chosen
            ? " picked"
            : detailed
              ? " named"
              : " light") +
        (below ? " below" : "") +
        (compactStop ? " compact-stop" : "") +
        (f.kind === "passage" ? " possible" : "");
      if (button.className !== className) button.className = className;
      const html =
        (rooftop
          ? ""
          : chosen
            ? icon("MapPin", 16)
            : detailed
              ? icon(catIcon(markerCat), compactStop ? 11 : 14)
              : "") +
        (compactStop ? "" : "<span>" + esc(label) + "</span>") +
        (!rooftop && this.alertIds.has(f.id)
          ? '<i class="map-news" aria-hidden="true"></i>'
          : "");
      if (button._text !== html) {
        setContent(button, html);
        button._text = html;
      }
      button.classList.toggle("lift", lift > 0);
      button.style.setProperty("--lift", lift + "px");
      button.style.width = wid + "px";
      button.style.height = height + "px";
      button.style.setProperty("--anchor", Math.round(x - xx) + "px");
      button.style.transform =
        "translate3d(" +
        xx.toFixed(2) +
        "px," +
        yy.toFixed(2) +
        "px,0)" +
        (rooftop ? " rotate(" + angle + "rad)" : "");
      visible.add(f.id);
      used.push(rect);
    }
    for (const [id, button] of this.buttons)
      if (button.hidden === visible.has(id)) button.hidden = !visible.has(id);
    exclude.push(...used);
  }
  hit(x, y) {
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
            return walk.owner;
        }
      }
    }
    if (!this.gl.hidden && this.gpu) {
      const id = this.gpu.pick(x, y);
      if (id) return this.world.byId.get(id)?.anonymous ? null : id;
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
  bind() {
    const el = this.frame,
      m = this.inputs,
      done = (e) => {
        if (!m.has(e.pointerId)) return;
        const was = m.get(e.pointerId);
        m.delete(e.pointerId);
        if (!m.size && this.dragging) {
          this.dragging = false;
          this.request();
        }
        el.classList.toggle("moving", m.size > 0);
        if (this.pinch && m.size < 2) {
          const pinch = this.pinch;
          this.pinch = null;
          if (this.zoomOrigin && e.type === "pointerup" && pinch.scaling)
            this.snap(this.zoomOrigin);
          else {
            this.zoomOrigin = null;
            this.request();
          }
          for (const item of m.values()) {
            item.sx = item.x;
            item.sy = item.y;
            item.drag = false;
          }
        }
        if (
          e.type !== "pointerup" ||
          was.drag ||
          was.noclick ||
          e.button !== 0 ||
          m.size
        )
          return;
        if (was.marker) {
          was.marker.click();
          return;
        }
        const { site, pixels } = this.campusAt(was.x, was.y, this.visible);
        const overview =
          site &&
          (this.smallSites.has(site.id) ||
            (this.transit?.active &&
              this.v.zoom <= this.campusCamera(site).zoom * 1.05));
        if (this.transit?.hit(was.x, was.y, overview && pixels === 0)) return;
        if (overview && pixels <= (e.pointerType === "touch" ? 7 : 3)) {
          this.openCampus(site.id);
          return;
        }
        if (this.transit?.active && !this.transit.name) return;
        const id = this.hit(was.x, was.y);
        if (id?.key) {
          this.onRide(id);
          return;
        }
        if (id || this.venuePin || (this.f && !this.showNews && !this.ride))
          this.select(id);
      };
    el.addEventListener("pointerdown", (e) => {
      const marker = e.target.closest(
        "#labels button,#campus-labels button,#ride-layer button",
      );
      if (
        e.button !== 0 ||
        (!marker &&
          e.target.closest(
            "button,a,select,input,dialog,.float-panel,.room-shape",
          ))
      )
        return;
      clearTimeout(this.snapTimer);
      this.zoomOrigin = null;
      this.wheelState = null;
      const [x, y] = pt(e, el.getBoundingClientRect());
      el.setPointerCapture(e.pointerId);
      const item = {
        marker,
        x,
        y,
        sx: x,
        sy: y,
        drag: false,
        noclick: m.size > 0,
      };
      for (const v of m.values()) v.noclick = true;
      m.set(e.pointerId, item);
      el.classList.add("moving");
      if (m.size === 2) {
        const [a, b] = m.values();
        const camera = this.destination || this.v;
        const origin = this.zoomStart(
          camera.zoom,
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
          null,
          true,
        );
        this.pinch = {
          origin,
          camera: { ...camera },
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          span: Math.hypot(a.x - b.x, a.y - b.y),
        };
      }
    });
    el.addEventListener("pointermove", (e) => {
      if (!m.has(e.pointerId)) return;
      const [x, y] = pt(e, el.getBoundingClientRect()),
        old = m.get(e.pointerId);
      if (m.size === 2) {
        const b = Array.from(m.values()).find((j) => j !== old);
        const pinch = this.pinch,
          { span, camera, origin } = pinch;
        const distance = Math.hypot(x - b.x, y - b.y);
        const dx = (x + b.x) / 2 - pinch.x,
          dy = (y + b.y) / 2 - pinch.y;
        if (span > 12 && distance > 12) {
          pinch.scaling ||=
            Math.abs(distance - span) > Math.max(6, span * 0.05);
          pinch.panning ||= Math.hypot(dx, dy) > 6;
          if (pinch.scaling || pinch.panning) {
            this.userMoved = true;
            this.zoomOrigin = origin;
            const zoom = clamp(
              camera.zoom * (pinch.scaling ? distance / span : 1),
              this.minZoom,
              this.maxZoom,
            );
            const shift = 1 / camera.zoom - 1 / zoom;
            const cx =
              camera.cx +
              (pinch.x - this.v.w / 2) * shift -
              (pinch.panning ? dx / zoom : 0);
            const cy =
              camera.cy -
              ((pinch.y - this.v.h / 2) * shift -
                (pinch.panning ? dy / zoom : 0)) /
                Math.cos(this.v.tilt);
            this.moveTo({ cx, cy, zoom }, false);
          }
        }
        old.drag = true;
      } else if (m.size === 1) {
        if (Math.hypot(x - old.sx, y - old.sy) > (old.noclick ? 10 : 4))
          old.drag = true;
        if (old.drag) {
          this.dragging = true;
          this.pan(x - old.x, y - old.y);
        }
      }
      old.x = x;
      old.y = y;
    });
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"])
      el.addEventListener(n, done);
    el.addEventListener("dblclick", (e) => {
      if (e.target.closest("button,a,.float-panel")) return;
      const [x, y] = pt(e, el.getBoundingClientRect());
      this.zoom(2, x, y, true);
    });
    el.addEventListener(
      "wheel",
      (e) => {
        if (e.target.closest(".floatbar,.float-panel,#navtools,a,#ranges"))
          return;
        const [x, y] = pt(e, el.getBoundingClientRect());
        e.preventDefault();
        this.wheel(e, x, y);
      },
      { passive: false },
    );
    el.addEventListener("keydown", (e) => {
      if (e.target !== el) return;
      const delta = {
        ArrowUp: [0, 43],
        ArrowDown: [0, -43],
        ArrowLeft: [43, 0],
        ArrowRight: [-43, 0],
      }[e.key];
      if (delta) {
        this.pan(...delta);
        e.preventDefault();
      }
      if (["+", "=", "-", "Home"].includes(e.key)) {
        this.ctrl(e.key === "-" ? "minus" : e.key === "Home" ? "fit" : "plus");
        e.preventDefault();
      }
    });
  }
}
