import type { Bounds, Camera, Point } from "@life-ustc/campus-map";
import { english, t } from "./language";
import schedule, { type FeederSchedule } from "./services";
import { lineName, stationName } from "./stations";
import { btn, esc, labelOf, url } from "./ui";

type MapPlace = Parameters<typeof labelOf>[0];
type FeederPlaces = ReadonlyMap<string, MapPlace>;

export type FeederPath = FeederSchedule["path"] & {
  name: string;
  boarding: string;
  ids: string[];
};
export type FeederDot = {
  x: number;
  y: number;
  id: string;
  i: number;
  box?: Bounds;
};

type FeederView = {
  proj(p: Point): Point;
  v: Pick<Camera, "w" | "h">;
  frame: HTMLElement;
  controlsInside(container: HTMLElement): Bounds[];
  world: { byId: FeederPlaces };
};

const routes = Object.entries(schedule.feeders);
const placeLabel = (places: FeederPlaces, id: string) => {
  const place = places.get(id);
  return place ? labelOf(place) : id;
};
export const feederOptions = routes.map(([name]) => name);
const feederTitles: Record<string, string> = {
  复兴集: "Fuxingji Metro Shuttle",
  科大先研院: "USTC Gaoxin Campus Shuttle",
};
export const feederTitle = (name: string) => {
  const title = schedule.feeders[name]?.title ?? name;
  return english ? feederTitles[name] || title : title;
};

function routeChoice(name: string, id: string) {
  const route = schedule.feeders[name];
  if (!route) return "";
  const subtitle =
    id === route.stops[0]
      ? route.hours
      : t("本站时刻未公布", "No published times at this stop");
  return btn(
    "feeder",
    name,
    "<b>" + esc(feederTitle(name)) + "</b><span>" + esc(subtitle) + "</span>",
    "board-choice",
    "",
    'data-boarding="' + esc(id) + '"',
  );
}
export function feederLinks(id: string, places: FeederPlaces) {
  const returning = routes.find(([, r]) => r.drop === id);
  if (returning)
    return (
      "<p>" +
      t("仅下车 · 乘车请到", "Drop-off only. Board at ") +
      esc(placeLabel(places, returning[1].stops[0])) +
      "</p>" +
      btn(
        "place",
        returning[1].stops[0],
        t("查看校内上车点", "Show campus boarding stop"),
        "inline-action",
      )
    );
  const choices = routes
    .filter(([, route]) => route.stops.includes(id))
    .map(([name]) => routeChoice(name, id))
    .join("");
  return choices
    ? '<div class="inside-list destinations">' + choices + "</div>"
    : "";
}
export function feederRoute(name: string, id: string, places: FeederPlaces) {
  const r = schedule.feeders[name];
  if (!r) return "";
  const stops = r.stops,
    hub = stops[0],
    end = r.drop;

  const row = (fid: string, title: string, hint = "") =>
    btn(
      "place",
      fid,
      "<b>" + esc(title) + "</b><span>" + esc(hint) + "</span>",
      "board-choice" + (fid === id ? " boarding" : ""),
    );
  const parts = stops.map((fid) =>
    row(
      fid,
      placeLabel(places, fid),
      fid === id
        ? t("上车", "Board")
        : fid === r.transfer
          ? t("换乘" + r.line, "Transfer to " + lineName(r.line))
          : fid === hub
            ? t("始发", "Origin")
            : "",
    ),
  );

  parts.push(row(end, placeLabel(places, end), t("下车", "Alight")));
  return (
    '<div class="ride-summary"><b>' +
    t("始发站首末班", "First and last departures") +
    "</b><span>" +
    esc(r.hours) +
    "</span></div>" +
    '<p class="description">' +
    t(
      "中途各站及其余班次的时刻未公布。",
      "Intermediate stops and other departures have no published times.",
    ) +
    "</p>" +
    (r.partial
      ? "<small>" +
        t(
          "虚线为推定返程走向",
          "Dashed lines show the approximate return route",
        ) +
        "</small>"
      : "") +
    '<div class="inside-list feeder-stops">' +
    parts.join("") +
    '</div><div class="ride-buttons">' +
    url(
      r.source,
      t("运营时间来源", "Operating hours source"),
      "inline-action",
    ) +
    url(
      "/catalog/bus?" +
        new URLSearchParams({ view: "routes", route: name, boarding: id }),
      t("校车查询", "Campus shuttle schedules"),
      "inline-action",
    ) +
    "</div>"
  );
}
export function feederPanel(name: string) {
  const route = schedule.feeders[name];
  return route
    ? '<div class="inside-list destinations">' +
        routeChoice(name, route.transfer) +
        "</div>"
    : "";
}
export const feederHubs = new Set([
  ...routes.flatMap(([, r]) => [r.stops[0], r.transfer, r.drop]),
]);

// Local metres in the district map. Stop indices refer to vertices in travel order.
export function feederPath(name: string, boarding: string): FeederPath | null {
  const route = schedule.feeders[name];
  return route
    ? { ...route.path, name, boarding, ids: [...route.stops, route.drop] }
    : null;
}
export function paintFeeder(
  c: CanvasRenderingContext2D,
  view: FeederView,
  line: FeederPath,
): FeederDot[] {
  const { color, indices, points, ids, turn, boarding } = line;
  const pts = points.map((p) => view.proj(p)),
    { w, h } = view.v;
  const dark = document.documentElement.dataset.theme === "dark";
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  function stroke(path: Point[], dashed = false) {
    c.beginPath();
    for (const [x, y] of path) c.lineTo(x, y);
    c.strokeStyle = dark ? "#122631" : "#fff";
    c.lineWidth = 8;
    c.stroke();
    if (dashed) c.setLineDash([7, 6]);
    c.strokeStyle = color;
    c.lineWidth = 4.5;
    c.stroke();
    c.setLineDash([]);
  }
  stroke(pts.slice(0, turn ? turn + 1 : undefined));
  if (turn) stroke(pts.slice(turn), true);
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i - 1],
      [u, v] = pts[i],
      n = Math.floor(Math.hypot(u - x, v - y) / 62);
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      c.save();
      c.translate(x + (u - x) * t, y + (v - y) * t);
      c.rotate(Math.atan2(v - y, u - x));
      c.beginPath();
      c.moveTo(-4, -4);
      c.lineTo(2, 0);
      c.lineTo(-4, 4);
      c.strokeStyle = color;
      c.lineWidth = 5;
      c.stroke();
      c.strokeStyle = "white";
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    }
  }
  const dots: FeederDot[] = ids.map((id, i) => {
    const [x, y] = pts[indices[i]];
    return { x, y, id, i };
  });
  const boxes: Bounds[] = [
    ...view.controlsInside(view.frame),
    ...dots.map(({ x, y }): Bounds => [x - 6, y - 6, x + 6, y + 6]),
  ];
  c.font = "600 12px system-ui";
  c.textBaseline = "middle";
  c.textAlign = "center";
  const transfer = schedule.feeders[line.name]?.transfer,
    hub = ids[0],
    end = ids.at(-1);
  const priority = (id: string) =>
    id === boarding
      ? 5
      : id === transfer
        ? 4
        : id === hub
          ? 3
          : id === end
            ? 2
            : 1;
  for (const dot of dots
    .slice()
    .sort((a, b) => priority(b.id) - priority(a.id))) {
    const { x, y, id } = dot;
    if (x < 0 || x > w || y < 0 || y > h) continue;
    c.beginPath();
    c.arc(x, y, id === boarding ? 7 : 5, 0, Math.PI * 2);
    c.fillStyle = id === boarding ? color : "white";
    c.fill();
    c.strokeStyle = id === boarding ? "white" : color;
    c.lineWidth = 2;
    c.stroke();
    const label =
      id === transfer
        ? t(line.name + "站", stationName(line.name))
        : english
          ? placeLabel(view.world.byId, id)
          : (view.world.byId.get(id)?.name ?? id);
    const width = c.measureText(label).width + 14;
    for (const [dx, dy] of (id === end
      ? [24, 50, -49]
      : [-24, 24, -50, 50]
    ).flatMap((d) => [
      [0, d],
      [-width * 0.4, d],
      [width * 0.4, d],
    ])) {
      const a = Math.max(5, Math.min(w - width - 5, x + dx - width / 2)),
        b = y + dy - 11,
        box: Bounds = [a, b, a + width, b + 22];
      if (
        b < 5 ||
        b + 22 > h - 5 ||
        boxes.some(
          ([l, t, r, d]) =>
            a < r + 3 && a + width > l - 3 && b < d + 3 && b + 22 > t - 3,
        )
      )
        continue;
      const tx = Math.max(a + 6, Math.min(a + width - 6, x));
      if (Math.abs(dy) > 25 || Math.abs(tx - x) > 4) {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(tx, b + (dy < 0 ? 22 : 0));
        c.strokeStyle = color;
        c.lineWidth = 1;
        c.stroke();
      }
      c.beginPath();
      c.roundRect(a, b, width, 22, 6);
      c.fillStyle = id === boarding ? color : dark ? "#182e37" : "#fffffff5";
      c.fill();
      c.strokeStyle = color;
      c.lineWidth = 1;
      c.stroke();
      c.fillStyle = id === boarding ? "white" : dark ? "#e5f0f3" : "#163a3b";
      c.fillText(label, a + width / 2, b + 11);
      dot.box = box;
      boxes.push(box);
      break;
    }
  }
  c.restore();
  return dots;
}
