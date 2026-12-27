import {
  type Bounds,
  type CampusAnchor,
  campusLayout,
  type Point,
} from "@life-ustc/campus-map";
import { setContent } from "./content";
import { t } from "./language";
import type { ResolvedMapPin, Viewer, ViewerCampus } from "./map";
import { $$, btn, campusFull, esc, shortName } from "./ui";

type CaptionPin = ResolvedMapPin & { group?: string };
type CaptionAnchor = CampusAnchor<CaptionPin> & { extra?: Point[] };

export class CampusCaptions {
  private lastNames = "";

  constructor(private readonly view: Viewer) {}

  clear() {
    this.view.captions.replaceChildren();
    this.lastNames = "";
  }

  draw(visible: ViewerCampus[], far: boolean): Bounds[] {
    const view = this.view;
    const { w, h, zoom } = view.v,
      small = w < 570;
    const used: Bounds[] = [
      [
        0,
        0,
        view.route ? (small ? 192 : 227) : small ? 157 : 186,
        small ? 50 : 72,
      ],
      [w - (small ? 63 : 100), 0, w, small ? 51 : 72],
      [0, h - (small ? 28 : 41), w, h],
      [
        w - (small ? 62 : 70),
        h / 2 - (small ? 108 : 159),
        w,
        h / 2 + (small ? 108 : 159),
      ],
    ];
    if (!view.searchPins.length && !view.spread && !visible.length) {
      view.campusTags = [];
      if (this.lastNames) {
        view.captions.replaceChildren();
        this.lastNames = "";
      }
      return used;
    }
    if (view.sidebarWidth() || view.searchPins.length) {
      const box = view.frame.getBoundingClientRect();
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
    if (view.transit?.name) {
      const [x, y] = view.proj(view.transit.position());
      used.push([x - 76, y - 38, x + 76, y + 18]);
    }
    const anchors: CaptionAnchor[] = [];
    let dots = "";
    for (const pin of view.aedPins.length ? view.aedPins : view.searchPins) {
      const [x, y] = view.proj(pin.f.p, pin.f.h || 0);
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
        pin.board && view.scope === "all" && anchors.find((a) => a.id === key);
      if (previous) {
        if (!previous.pin || !previous.extra) continue;
        previous.pin = { ...previous.pin, group: key };
        previous.extra.push([x, y]);
        previous.label =
          shortName[key] +
          " · " +
          (previous.extra.length + 1) +
          t(" 处", " stops");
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
    if (!view.searchPins.length && !view.aedPins.length && view.layers.labels)
      for (const s of visible) {
        if (
          (view.spread && !view.grouped) ||
          (view.grouped && !view.spreadPoints.some((f) => f.campus === s.id))
        )
          continue;
        if (
          !view.spread &&
          !far &&
          !view.smallSites.has(s.id) &&
          !view.transit?.name &&
          (s.id === view.scope || zoom > Math.min(0.66, w / 1000))
        )
          continue;
        const members = view.spreadPoints.filter((f) => f.campus === s.id);
        const pt = members.length
          ? members
              .map((f) => view.proj(f.p))
              .reduce<Point>(
                (p, q) => [
                  p[0] + q[0] / members.length,
                  p[1] + q[1] / members.length,
                ],
                [0, 0],
              )
          : view.proj(s.mid);
        if (pt[0] < 0 || pt[0] > w || pt[1] < 0 || pt[1] > h) continue;
        const count =
          (view.wideFilter || view.showNews) && !view.selectedStory
            ? s.features.filter((f) =>
                (view.wideFilter || view.newsIds).has(f.id),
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
        if (a.cost < 2400 || !a.pin) return true;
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
    view.campusTags = layout;
    let lines = "",
      names = "";
    if (view.spread && !view.searchPins.length && view.layers.labels)
      for (const item of view.spreadPoints) {
        const [x, y] = view.proj(item.p, item.h || 0);
        const size = view.grouped ? 3.3 : 5;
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
      const focus = view.site?.id === id && !view.wide();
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
        : view.spread
          ? "story-spread"
          : view.wideFilter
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
        pin
          ? t("查看", "View ") + (pin.full || label)
          : campusFull[id] + t("，放大查看", ", zoom in"),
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
      setContent(view.captions, code);
      this.lastNames = code;
    }
    return used;
  }
}
