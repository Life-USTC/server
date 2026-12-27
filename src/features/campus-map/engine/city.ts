import type { Bounds, Point } from "@life-ustc/campus-map";
import { t } from "./language";
import { busStopName, type Ride } from "./rules";
import {
  journeyLeg,
  type ShuttleCampuses,
  stopLocations,
} from "./shuttle-route";
import { btn, esc } from "./ui";

export { journeyLeg, routeExtent, stopLocations } from "./shuttle-route";
export type CityRide = Ride & { platformArrival?: string };

// A local equirectangular view keeps the relative direction of the campuses.

export function cityMap(
  data: ShuttleCampuses,
  w: number,
  h: number,
  trip: CityRide,
  px: (p: Point) => Point,
  occupied: Bounds[],
  near = false,
) {
  if (w < 64 || h < 64) return "";
  const dark = document.documentElement.dataset.theme === "dark";
  const halo = dark ? "#142631" : "white";
  const events = stopLocations(data, trip),
    small = w < 540;
  const fmt = (p: Point) => p.map((q) => Number(q.toFixed(1))).join(",");
  let paths = "",
    dots = "",
    labels = "";
  const coords = events.map((q) => px(q.p));
  const fixed = occupied.length;
  // Respect the predominant screen direction between consecutive visible stops.
  // A leader may drift sideways to avoid UI, but its caption should not swap ends.
  let previous: { x: number; y: number; cx: number; cy: number } | undefined;
  function preferredDirection(x: number, y: number) {
    const prior = previous;
    if (!prior) return (_cx: number, _cy: number) => 0;
    const dx = x - prior.x,
      dy = y - prior.y,
      vertical = Math.abs(dy) > Math.abs(dx);
    const dir = Math.sign(vertical ? dy : dx);
    if (!dir) return (_cx: number, _cy: number) => 0;
    return (cx: number, cy: number) => {
      const gap = dir * (vertical ? cy - prior.cy : cx - prior.cx);
      return gap <= 1 ? 7200 : Math.max(0, 13 - gap) * 5;
    };
  }
  function place(
    x: number,
    y: number,
    label: string,
    sub: string,
    index: number,
    kind: string,
  ) {
    const labelWidth = Array.from(label).reduce(
      (n, s) => n + ((s.codePointAt(0) ?? 0) > 255 ? 12.7 : 7.1),
      0,
    );
    const tight = w < 380,
      narrow = tight && h < 295;
    const width = Math.min(
        w - 16,
        Math.max(labelWidth + (tight ? 10 : 23), sub ? (tight ? 69 : 78) : 15),
      ),
      height = sub ? (narrow ? 32 : tight ? 36 : 43) : 28;
    const dx = x - w / 2,
      dy = y - h / 2,
      len = Math.hypot(dx, dy) || 1;
    const align = [dx / len, dy / len];
    const opts: [cost: number, x: number, y: number][] = [];
    const direction = preferredDirection(x, y);
    for (let i = 0; i < 8; i++) {
      for (const q of [
        align,
        [0, -1],
        [1, 0],
        [-1, 0],
        [0, 1],
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const a = Math.max(
          7,
          Math.min(
            w - width - 7,
            x + (width / 2 + 14 + 16 * i) * q[0] - width / 2,
          ),
        );
        const b = Math.max(
          9,
          Math.min(
            h - height - (small ? 35 : 46),
            y + (height / 2 + 16 + 15 * i) * q[1] - height / 2,
          ),
        );
        const blocked = (c: number, d: number, e: number, f: number) =>
          c < a + width + 3 && e > a - 3 && d < b + height + 4 && f > b - 4;
        const cost =
          direction(a + width / 2, b + height / 2) +
          occupied.filter((box) => blocked(...box)).length * 14000 +
          coords.filter(([nx, ny]) => blocked(nx - 4, ny - 4, nx + 4, ny + 4))
            .length *
            (sub ? 6300 : 270) +
          Math.hypot(x - a - width / 2, y - b - height / 2) +
          (q === align ? -42 : 0);
        opts.push([cost, a, b]);
      }
    }
    // If the preferred anchors are occluded on a small phone, search the remaining free space.
    if (opts.every((o) => o[0] > 4100)) {
      for (let b = 7; b <= h - height - 5; b += 5)
        for (let a = 6; a < w - width - 4; a += 5) {
          let cost = 0;
          const blocks = (c: number, d: number, e: number, f: number) =>
            c < a + width + 3 && e > a - 3 && d < b + height + 3 && f > b - 3;
          for (let i = 0; i < occupied.length; i++)
            if (blocks(...occupied[i])) cost += i < fixed ? 14000 : 24000;
          if (cost > 10000) continue;
          cost +=
            coords.filter(([nx, ny]) => blocks(nx - 4, ny - 4, nx + 4, ny + 4))
              .length * 4800;
          cost +=
            direction(a + width / 2, b + height / 2) +
            Math.hypot(x - a - width / 2, y - b - height / 2);
          opts.push([cost, a, b]);
        }
    }
    const [, a, by] = opts.sort((a, b) => a[0] - b[0])[0];
    if (sub) previous = { x, y, cx: a + width / 2, cy: by + height / 2 };
    occupied.push([a, by, a + width, by + height]);
    const ax = Math.max(a, Math.min(a + width, x)),
      ay = Math.max(by, Math.min(by + height, y));
    dots +=
      '<path d="M' +
      fmt([x, y]) +
      " L" +
      fmt([ax, ay]) +
      '" fill="none" stroke="' +
      (kind ? "#608a84" : "#8da29c") +
      '" stroke-width="1" stroke-dasharray="2.5 2"/>';
    labels += btn(
      "bus-location",
      index,
      "<strong>" +
        esc(label) +
        "</strong>" +
        (sub ? "<small>" + esc(sub) + "</small>" : ""),
      "city-label " + kind,
      sub
        ? t(label + " " + sub + "，查看位置", "View " + label + " · " + sub)
        : t(label + "，查看校区", "View " + label),
      'style="width:' +
        width +
        "px;height:" +
        height +
        "px;left:" +
        a +
        "px;top:" +
        by +
        'px"',
    );
  }
  const visits = events;
  for (let i = 0; i < coords.length - 1; i++) {
    const segment = journeyLeg(trip, i),
      color = i >= trip.start && i < trip.end ? "#027566" : "#84aaa6";
    const pts = segment ? segment.points.map(px) : [coords[i], coords[i + 1]];
    const d = "M" + pts.map(fmt).join("L");
    const dash = segment && !segment.draft ? "" : ' stroke-dasharray="7 5"';
    paths +=
      '<path d="' +
      d +
      '" stroke="' +
      halo +
      '" stroke-width="7" fill="none" stroke-linejoin="round"/><path d="' +
      d +
      '" stroke="' +
      color +
      '" stroke-width="4"' +
      dash +
      ' fill="none" stroke-linejoin="round" stroke-linecap="round"/>';
    let next = 48;
    for (let j = 1; j < pts.length; j++) {
      const [x, y] = pts[j - 1],
        dx = pts[j][0] - x,
        dy = pts[j][1] - y,
        len = Math.hypot(dx, dy);
      for (; next < len; next += 112) {
        const a = x + (dx * next) / len,
          b = y + (dy * next) / len;
        if (a < 0 || a > w || b < 0 || b > h) continue;
        paths +=
          '<path transform="translate(' +
          fmt([a, b]) +
          ") rotate(" +
          (Math.atan2(dy, dx) * 180) / Math.PI +
          ')" d="M-5 -5L3 0L-5 5Z" stroke="' +
          halo +
          '" fill="' +
          color +
          '" stroke-width="1.4" stroke-linejoin="round"/>';
      }
      next -= len;
    }
  }
  for (const [i, row] of visits.entries()) {
    const [x, y] = coords[i];
    const focusDot = row.boarding || row.alighting,
      fill = row.alighting ? "#d56825" : focusDot ? "#086c60" : "#557f77";
    if (!row.ref) {
      dots +=
        '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="9" fill="' +
        fill +
        '" fill-opacity=".09" stroke-dasharray="3 3" stroke="' +
        fill +
        '" stroke-width="1.5"/>';
    } else {
      if (focusDot)
        dots +=
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="14" fill="' +
          fill +
          '" opacity=".14"/>';
      dots +=
        '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="' +
        (focusDot ? 6.5 : 4.5) +
        '" fill="' +
        fill +
        '" stroke="#fff" stroke-width="2"/>';
    }
    if (near) continue;
    if (x < 0 || y < 0 || x > w || y > h) continue;
    const label = busStopName(row.label);
    const note =
      (row.boarding
        ? t("上车 ", "Board ")
        : row.alighting
          ? t("下车 ", "Alight ")
          : "") +
      (row.time
        ? (row.estimated ? t("约 ", "About ") : "") + row.time
        : row.alighting && trip?.platformArrival
          ? t("约 ", "About ") + trip.platformArrival
          : "");
    place(
      x,
      y,
      label,
      note,
      i,
      focusDot ? "current" + (row.alighting ? " end" : "") : "",
    );
  }
  return (
    '<svg class="city-svg" aria-hidden="true" width="100%" height="100%" viewBox="0 0 ' +
    w +
    " " +
    h +
    '">' +
    paths +
    dots +
    "</svg>" +
    labels
  );
}
