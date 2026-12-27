import { english, t } from "./language.js";
import schedule from "./services.js";
import { lineName, stationName } from "./stations.js";
import { btn, esc, labelOf, url } from "./ui.js";

const routes = Object.entries(schedule.feeders);
export const feederOptions = routes.map(([name]) => name);
const feederTitles = {
  复兴集: "Fuxingji Metro Shuttle",
  科大先研院: "USTC Gaoxin Campus Shuttle",
};
export const feederTitle = (name) =>
  english
    ? feederTitles[name] || schedule.feeders[name].title
    : schedule.feeders[name].title;

function routeChoice(name, id) {
  const route = schedule.feeders[name];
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
export function feederLinks(id, places) {
  const returning = routes.find(([, r]) => r.drop === id);
  if (returning)
    return (
      "<p>" +
      t("仅下车 · 乘车请到", "Drop-off only. Board at ") +
      esc(labelOf(places.get(returning[1].stops[0]))) +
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
export function feederRoute(name, id, places) {
  const r = schedule.feeders[name];
  if (!r) return "";
  const stops = r.stops,
    hub = stops[0],
    end = r.drop;

  const row = (fid, title, hint = "") =>
    btn(
      "place",
      fid,
      "<b>" + esc(title) + "</b><span>" + esc(hint) + "</span>",
      "board-choice" + (fid === id ? " boarding" : ""),
    );
  const parts = stops.map((fid) =>
    row(
      fid,
      labelOf(places.get(fid)),
      fid === id
        ? t("上车", "Board")
        : fid === r.transfer
          ? t("换乘" + r.line, "Transfer to " + lineName(r.line))
          : fid === hub
            ? t("始发", "Origin")
            : "",
    ),
  );

  parts.push(row(end, labelOf(places.get(end)), t("下车", "Alight")));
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
export function feederPanel(name) {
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
export function feederPath(name, boarding) {
  const route = schedule.feeders[name];
  return { ...route.path, name, boarding, ids: [...route.stops, route.drop] };
}
export function paintFeeder(c, view, line) {
  const { color, indices, points, ids, turn, boarding } = line;
  const pts = points.map((p) => view.proj(p)),
    { w, h } = view.v;
  const dark = document.documentElement.dataset.theme === "dark";
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  function stroke(path, dashed) {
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
  const dots = ids.map((id, i) => {
    const [x, y] = pts[indices[i]];
    return { x, y, id, i };
  });
  const boxes = [
    ...view.controlsInside(view.frame),
    ...dots.map(({ x, y }) => [x - 6, y - 6, x + 6, y + 6]),
  ];
  c.font = "600 12px system-ui";
  c.textBaseline = "middle";
  c.textAlign = "center";
  const transfer = schedule.feeders[line.name].transfer,
    hub = ids[0],
    end = ids.at(-1);
  const priority = (id) =>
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
          ? labelOf(view.world.byId.get(id))
          : view.world.byId.get(id).name;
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
        box = [a, b, a + width, b + 22];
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
