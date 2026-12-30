import {
  type Bounds,
  bounds,
  type Point,
  type Ring,
  roofBox,
  roofName,
} from "@life-ustc/campus-map";
import type { MapFeature } from "./atlas-types";
import { setContent } from "./content";
import { feederHubs } from "./feeders";
import { english, t } from "./language";
import type { Viewer } from "./map";
import {
  $,
  catColor,
  catIcon,
  esc,
  icon,
  labelOf,
  matchesCategory,
  placeTitle,
} from "./ui";
import policy from "./venue-data";
import { clamp } from "./viewer-geometry";

interface StreetOption {
  score: number;
  rect: Bounds;
  cx: number;
  cy: number;
  angle: number;
  path: Point[];
  i: number;
  t: number;
}

interface LabelButton extends HTMLButtonElement {
  _street?: StreetOption;
  _text?: string;
  _anchor?: number;
}

const strongOrder = policy.labelPriority;
const labelRank = (f: MapFeature) =>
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
function fitRoof(
  f: MapFeature,
  wid: number,
  height: number,
  fontSize: number,
  existing: boolean | undefined,
  rank: number,
  zoom: number,
  tilt: number,
) {
  const box = roofBox(f, wid, height);
  const fit = existing ? 1 : 0.96;
  if (!box) return null;
  // Project the roof axis, then bound all four text corners in roof space.
  const t = Math.cos(tilt),
    c = Math.cos(box.angle),
    s = Math.sin(box.angle);
  const angle = Math.atan2(-s * t, c);
  const length = Math.hypot(c, s * t),
    skew = Math.abs(c * s * (1 / t - t)) / length;
  const capacity = () =>
    Math.min(
      (box.width * zoom) / (wid / length + height * skew),
      (box.height * zoom * t) / (height * length),
    );
  const room = capacity();
  if (room * fit < 1) {
    if (rank < 700 || room * fit < 10 / fontSize) return null;
    wid = Math.ceil((wid * 10) / fontSize);
    height = 12;
    fontSize = 10;
    if (capacity() < 1) return null;
  }
  return { center: box.center, wid, height, fontSize, angle };
}

export class ViewerLabels {
  private readonly roofBounds = new WeakMap<Ring, Bounds>();
  private readonly widths = new Map<string, number>();
  private buttons = new Map<string, LabelButton>();
  private candidates: { f: MapFeature; roof: string; rank: number }[] = [];
  private labelCache: string | null = null;

  constructor(private readonly view: Viewer) {}

  invalidate() {
    this.labelCache = null;
  }

  clearPlaces() {
    this.view.labels.replaceChildren();
    this.invalidate();
  }

  private drawStreet(
    f: MapFeature,
    label: string,
    w: number,
    h: number,
    blocked: Bounds[],
    visible: Set<string>,
    used: Bounds[],
  ) {
    const view = this.view;
    const width = Math.ceil(view.ctx.measureText(label).width) + 8;
    const options: StreetOption[] = [];
    const previous = this.buttons.get(f.id)?._street;
    for (const path of f.path || []) {
      const pts = path.map((p) => view.proj(p, 0));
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
            2.5 * view.v.zoom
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
        const offer = (t: number, keep = false) => {
          if (t < lo || t > hi) return;
          const cx = x + t * dx,
            cy = y + t * dy;
          const rect: Bounds = [cx - rx, cy - ry, cx + rx, cy + ry];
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
      el.title = placeTitle(f);
      this.buttons.set(f.id, el);
      view.labels.append(el);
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
  drawLabels(exclude: Bounds[], far: boolean) {
    const view = this.view;
    const { w, h, zoom, tilt } = view.v,
      s = view.site,
      layers = view.layers,
      small = w < 540;
    if (!s) return;
    const sig = [
      view.spread,
      view.scope,
      view.route,
      Array.from(view.newsIds).join("/"),
      view.showNews,
      view.selectedStory,
      view.newsFilter,
      s.id,
      view.f?.id,
      view.room,
      view.filter,
      !!view.ride,
      ...view.transitMarks.entries(),
      ...view.alertIds,
      ...Object.values(layers),
    ].join(":");
    if (this.labelCache !== sig) {
      this.labelCache = sig;
      view.labels.replaceChildren();
      this.candidates = view.world.features
        .filter((f) => {
          if (f.hidden || (f.anonymous && f.kind === "area")) return false;
          // Route overlays draw their own stops. The local stop view also
          // needs its selected alighting marker.
          if (f.dropOnly && !(view.ride && !view.route && f.id === view.f?.id))
            return false;
          if (f.id === view.f?.id) return true;
          if (!layers.labels || (view.route && view.transitMarks.has(f.id)))
            return false;
          if (view.showNews) return !view.grouped && view.newsIds.has(f.id);
          if (
            f.name === "公共卫生间" ||
            (f.parent &&
              f.kind !== "poi" &&
              view.filter === "all" &&
              !f.publicStop &&
              !view.transitMarks.has(f.id))
          )
            return false;
          if (
            f.archived ||
            (f.parent &&
              view.world.byId.get(f.parent)?.restaurants &&
              view.filter !== "food")
          )
            return false;
          if (view.wideFilter) return view.wideFilter.has(f.id);
          if (view.filter === "bus")
            return layers.service && view.transitMarks.has(f.id);
          if (f.kind === "stop" && !view.transitMarks.has(f.id)) return false;
          if (f.kind === "candidate") return false;

          if (
            (f.cat === "gate" && !layers.gates) ||
            (f.cat === "bus" && !layers.service)
          )
            return false;
          if (f.limit && f.cat === "gate" && view.filter !== "gate")
            return false;
          if (f.anonymous && !f.match) return false;
          if (
            view.filter &&
            view.filter !== "all" &&
            !matchesCategory(f, view.filter)
          )
            return false;
          return !!f.name;
        })
        .map((f) => ({
          f,
          roof: f.kind === "building" && f.poly ? roofName(labelOf(f)) : "",
          rank:
            view.f?.id === f.id
              ? 9999
              : f.parent && view.filter === "all"
                ? 200
                : view.filter === "shop" && f.campus === s.id
                  ? /超市|便利店/.test(f.name)
                    ? 900
                    : 800
                  : view.alertIds.has(f.id)
                    ? 973
                    : labelRank(f),
        }))
        .sort((a, b) => b.rank - a.rank);
      this.buttons = new Map();
    }
    const ctx = view.ctx;
    ctx.font =
      "600 " +
      (small ? 11 : 12) +
      'px "Noto Sans CJK SC", "PingFang SC", sans-serif';
    const used: Bounds[] = [],
      visible = new Set<string>();
    const roofs: Bounds[] = [];
    if (zoom >= 0.55)
      for (const site of view.visible)
        for (const f of site.features) {
          if (f.kind !== "building" || !f.poly) continue;
          const [x, y] = view.proj(f.p, f.h);
          if (
            x < -120 * zoom ||
            x > w + 120 * zoom ||
            y < -120 * zoom ||
            y > h + 120 * zoom
          )
            continue;
          for (const [ring] of f.poly) {
            let roof = this.roofBounds.get(ring);
            if (!roof) {
              roof = bounds(ring);
              this.roofBounds.set(ring, roof);
            }
            const [left, bottom, right, top] = roof;
            const [l, t] = view.proj([left, top], f.h);
            const [r, b] = view.proj([right, bottom], f.h);
            roofs.push([l, Math.min(t, b), r, Math.max(t, b)]);
          }
        }
    const block: Bounds[] = [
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
    block.push(...exclude, ...(view.transit?.stationSpace || []));
    if (view.venuePin && view.f) {
      const card = $("#venue-pin"),
        [x, y] = view.proj(
          view.f.p,
          (view.f.h || 0) + (view.f.kind === "zone" ? 13 : 0),
        );
      card.classList.toggle("stop-pin", view.f.kind === "stop");
      const cw = card.offsetWidth,
        ch = card.offsetHeight;
      const lower = y - ch - 22 < (h < 320 ? 37 : 53) && y + ch + 24 < h;
      const linear = ["walkway", "road"].includes(view.f.kind);
      card.classList.toggle("linear", linear);
      const py = linear
        ? Math.max(8, h - ch - 36)
        : lower
          ? y + 22
          : Math.max(6, y - ch - 22);
      const toolbar = $("#navtools").getBoundingClientRect(),
        frame = view.frame.getBoundingClientRect();
      const right =
        toolbar.width &&
        toolbar.top - frame.top < py + ch + 6 &&
        toolbar.bottom - frame.top > py - 6
          ? toolbar.left - frame.left
          : w;
      const shift = view.f.parking
        ? Math.sign(view.f.parking[0][0]) * Math.max(0, cw / 2 - 11)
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
      view.visible.map((site) => [site.id, view.campusCamera(site).zoom]),
    );
    for (const { f, rank, roof } of this.candidates) {
      const chosen = rank === 9999;
      const prior = this.buttons.get(f.id);
      const existing = prior && !prior.hidden;
      const visibilityZoom = zoom * (existing ? 1.075 : 1);
      if (chosen && view.deck) continue;
      if (chosen && view.venuePin && f.kind !== "road") continue;
      const filter = view.showNews || (view.filter && view.filter !== "all");
      const nearby = f.publicStop && view.scope.startsWith("rail-");
      if (!nearby && !chosen && (far || (view.route && zoom < 0.42)) && !filter)
        continue;
      if (!nearby && !chosen && !filter && view.smallSites.has(f.campus))
        continue;
      if (!chosen && zoom < 0.1 && !view.spread) continue;
      if (!chosen && !filter) {
        // Buildings claim space first. Tenants are available in the building
        // card at any scale, and independently at storefront scale or via filters.
        if (
          f.kind === "poi" &&
          (f.parent || matchesCategory(f, "shop")) &&
          !f.publicStop &&
          !view.transitMarks.has(f.id) &&
          visibilityZoom < 4
        )
          continue;
        const scale =
          visibilityZoom / (campusScale.get(f.campus) || view.baseZoom);
        const local =
          f.external ||
          (f.publicStop && !feederHubs.has(f.id)) ||
          f.kind === "door";
        const minor =
          (f.kind === "building" && rank < 700) || f.kind === "road";
        const house = roof.endsWith("#");
        if (!view.transitMarks.has(f.id) && !nearby) {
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
          if (!nearby && f.publicStop && zoom < 0.32 && view.scope !== f.campus)
            continue;
          if (f.name === "公共卫生间" && zoom < 3) continue;
          if (
            (rank < 160 || f.kind === "door") &&
            visibilityZoom < view.baseZoom * 3.65
          )
            continue;
          if (rank < 400 && visibilityZoom < view.baseZoom * 1.35) continue;
          if (f.name === "运动场地" || f.name === "未命名门点") continue;
          if (
            f.kind === "passage" &&
            visibilityZoom < view.baseZoom * 1.07 &&
            !(layers.service && view.transitMarks.has(f.id))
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
      let [x, y] = view.proj(f.p, (f.h || 0) + (f.kind === "zone" ? 13 : 0));
      if (x < 0 || x > w || y < 0 || y > h) continue;
      const transitName = view.transitMarks.get(f.id);
      const riding =
        layers.service &&
        transitName !== undefined &&
        !(filter && view.filter !== "bus");
      const markerCat = f.publicStop ? "publicStop" : riding ? "bus" : f.cat;
      let rooftop = !!roof && !riding && !(chosen && (view.room || view.floor));
      let label = rooftop
        ? roof
        : chosen && view.room
          ? view.room
          : riding
            ? transitName
            : labelOf(f);
      if (chosen && !view.room && view.floor) label += " · " + view.floor + "F";
      if (f.kind === "door" && !chosen)
        label = filter ? labelOf(f) : t("入口", "Entrance");
      const maxLength = english ? 24 : 14;
      if (!rooftop && label.length > maxLength)
        label = label.slice(0, maxLength - 1) + "…";
      const detailed =
        chosen ||
        f.hasPlan ||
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
      let textWidth = this.widths.get(sizeKey);
      if (textWidth === undefined) {
        textWidth = Math.ceil(ctx.measureText(label).width);
        this.widths.set(sizeKey, textWidth);
      }
      let wid = rooftop
        ? textWidth + 3
        : Math.min(w - 18, textWidth + (chosen ? 51 : detailed ? 33 : 12));
      let fontSize = small ? 11 : 12,
        angle = 0;
      if (rooftop) {
        const layout = fitRoof(
          f,
          wid,
          height,
          fontSize,
          existing,
          rank,
          zoom,
          tilt,
        );
        if (layout) {
          ({ wid, height, fontSize, angle } = layout);
          [x, y] = view.proj(layout.center, view.mode === "3d" ? f.h : 0);
        } else if (!view.deck && (f.hasPlan || f.cat === "library")) {
          // A campus view should still identify teaching buildings and libraries
          // when their roofs are too small for a readable name.
          rooftop = false;
          wid = textWidth + 33;
          height = 24;
        } else continue;
      }
      if (rooftop) {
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
        lift = 0;
      let rect: Bounds = [0, 0, 0, 0];
      const pad = (rooftop ? 1.5 : zoom < 1.3 ? 9 : 3) + (existing ? 0 : 1.5);
      const clash = ([a, b, c, d]: Bounds) =>
        rect[0] < c + pad &&
        rect[2] > a - pad &&
        rect[1] < d + pad &&
        rect[3] > b - pad;
      const positions = rooftop ? [0] : chosen ? [yy < 52 ? -1 : 0] : [0];
      if (!chosen && !rooftop) {
        if (f.parent || view.filter === "shop") positions.push(-1, 12, 24);
        if (rank >= 880 || f.external) positions.push(10, 21, 34);
        if (f.publicStop || f.kind === "building" || yy < 52)
          positions.push(-1);
        if (
          existing &&
          prior._anchor != null &&
          positions.includes(prior._anchor)
        )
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
        button.dataset.do = view.selectedStory
          ? "story-point"
          : riding && f.kind !== "stop"
            ? "boarding-pin"
            : "place";
        button.dataset.v = f.id;
        button.title =
          (riding
            ? label + t(" · 乘车位置参考", " · Approximate boarding point")
            : placeTitle(f)) +
          (view.alertIds.has(f.id)
            ? t(" · 有当期通知", " · Current notice")
            : "") +
          (f.kind === "passage"
            ? t("（通道候选）", " (possible passage)")
            : "");
        button.setAttribute("aria-label", button.title);
        button.style.setProperty("--tone", catColor(markerCat));
        view.labels.append(button);
        this.buttons.set(f.id, button);
      }
      button._anchor = anchor;
      button.style.fontSize = rooftop ? fontSize + "px" : "";
      if (button.hidden) button.hidden = false;
      const className =
        "map-place" +
        (view.alertIds.has(f.id) ? " has-news" : "") +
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
        (!rooftop && view.alertIds.has(f.id)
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
}
