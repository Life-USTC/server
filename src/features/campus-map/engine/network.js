import { bounds, fitView } from "@life-ustc/campus-map";
import network from "../data/network.json";
import { feederPanel, feederPath, paintFeeder } from "./feeders.js";
import { english, t } from "./language.js";
import { isHoliday, wd } from "./rules.js";
import {
  englishStationName,
  lineName,
  lineNumber,
  stationExit,
  stationName,
} from "./stations.js";
import { btn, clean, esc, icon, url } from "./ui.js";

const { routes, stations } = network;
const entries = Object.entries(stations);
for (const e of stations["南七里"].exits)
  e.closed = !["C", "D", "E"].includes(e.ref);
const lines = Object.keys(routes).sort((a, b) =>
  a.localeCompare(b, "zh", { numeric: true }),
);
const member = (l, n) =>
  Object.hasOwn(routes, l) &&
  Object.hasOwn(stations, n) &&
  Object.hasOwn(stations[n].tables, l);
const terminals = new Set(
  lines.flatMap((l) => [routes[l].names[0], routes[l].names.at(-1)]),
);
const points = (l) => routes[l].names.filter((n) => member(l, n));
let tracks;
const createTracks = () =>
  lines.map((line) => {
    const segments = routes[line].paths || [
      points(line).map((name) => stations[name].p),
    ];
    const path = new Path2D();
    for (const nodes of segments)
      nodes.forEach(
        ([x, y], i) => void (i ? path.lineTo(x, y) : path.moveTo(x, y)),
      );
    return { line, path, rect: bounds(segments.flat()) };
  });
function chipColor(hex) {
  const rgb = hex
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16));
  const weights = [0.2126, 0.7152, 0.0722];
  for (let scale = 1; scale > 0; scale -= 0.025) {
    const c = rgb.map((x) => Math.round(x * scale));
    const y = c.reduce(
      (sum, x, i) =>
        sum +
        weights[i] *
          (x <= 10 ? x / 3294.6 : ((x / 255 + 0.055) / 1.055) ** 2.4),
      0,
    );
    if (y <= 0.183) return "rgb(" + c.join(",") + ")";
  }
}
const swatches = Object.fromEntries(
  lines.map((l) => [l, chipColor(routes[l].color)]),
);
const tag = (l) =>
  '<b class="line-swatch" style="--line:' +
  swatches[l] +
  '">' +
  esc(lineName(l)) +
  "</b>";
const mark = (name, el) =>
  btn(
    "station",
    name,
    el,
    "station-result",
    t("查看" + name + "时刻", "Times for " + stationName(name)),
  );
const routeButton = (l) =>
  btn("line", l, tag(l), "line-select", t("查看" + l, "View " + lineName(l)));
const panelHeader = (title, back = "") =>
  '<div class="rail-title">' +
  (back
    ? btn(
        "line",
        back === "all" ? "" : back,
        icon("ChevronLeft", 17),
        "",
        t("返回线路", "Back to lines"),
      )
    : "") +
  "<strong>" +
  esc(title) +
  "</strong>" +
  btn(
    "leave-network",
    "",
    icon("X", 17),
    "",
    t("关闭地铁", "Close metro panel"),
  ) +
  "</div>";

const isCurrent = (mode, date) => {
  const day = wd(date),
    rest = day === 0 || day === 6 || isHoliday(date);
  if (mode === "全日") return true;
  if (rest) return mode === "节假日";
  return (
    mode === "工作日" || (day === 5 ? mode === "周五" : mode.includes("周一"))
  );
};
const englishModes = {
  全日: "All days",
  周五: "Fridays",
  工作日: "Weekdays",
  "工作日(周一至周四)": "Mon–Thu",
  节假日: "Weekends and holidays",
};
const shortMode = (k) =>
  english
    ? englishModes[k] || k
    : k.replace("工作日(周一至周四)", "周一至周四");
const directionName = (direction) =>
  english
    ? "Towards " + stationName(direction.replace(/方向$/, ""))
    : direction;
function schedule(n, l, date, all = false) {
  const rows = Object.entries(stations[n].tables[l])
    .map(([dir, times]) => {
      const time = times.find(([mode]) => isCurrent(mode, date));
      const row = ([mode, a, b]) =>
        '<div class="rail-times"><span>' +
        esc(all ? shortMode(mode) : directionName(dir)) +
        "</span><b>" +
        esc(a) +
        "</b><b>" +
        (b < a ? "<small>" + t("次日", "+1 day") + "</small>" : "") +
        esc(b) +
        "</b></div>";
      return all
        ? "<h4>" + esc(directionName(dir)) + "</h4>" + times.map(row).join("")
        : time
          ? row(time)
          : "";
    })
    .join("");
  return (
    '<section><div class="rail-times">' +
    routeButton(l) +
    "<span>" +
    t("首班", "First") +
    "</span><span>" +
    t("末班", "Last") +
    "</span></div>" +
    rows +
    "</section>"
  );
}
function entranceList(s) {
  if (!s.exits) return "";
  const refs = s.exits
    .filter((e) => !e.closed)
    .map((e) => e.ref)
    .filter(Boolean)
    .sort();
  return (
    "<h4>" +
    t("出入口", "Entrances and exits") +
    (s.exits.every((e) => e.walk)
      ? ""
      : s.exits.some((e) => e.walk)
        ? t(" · 部分通道已标注", " · Some passages mapped")
        : "") +
    "</h4>" +
    [...new Set(refs)]
      .map((ref) =>
        btn(
          "rail-exit",
          ref,
          esc(ref),
          "exit-key",
          t("定位" + ref + "口", "Locate " + stationExit(ref)),
        ),
      )
      .join("")
  );
}
export function validNetwork(line, name) {
  return (
    (!line || Object.hasOwn(routes, line)) &&
    (!name || Object.hasOwn(stations, name)) &&
    (!line || !name || member(line, name))
  );
}
let searchNames;
export function networkResults(query) {
  const metroKeyword = /地铁|轨道交通|\bmetro\b/i;
  const raw = clean(
    query.replace(/^(合肥)?(轨道交通|地铁)|^(hefei\s+)?metro\b/i, ""),
  );
  const q = entries.some(([n]) => clean(n) === raw)
    ? raw
    : raw.replace(/站$/, "");
  if (!q)
    return metroKeyword.test(query)
      ? '<section class="transport-hits">' +
          btn("network", "", t("合肥地铁", "Hefei Metro"), "station-result") +
          "</section>"
      : "";
  const match = lines.filter(
    (l) =>
      clean(l) === q ||
      clean(lineNumber(l)) === q ||
      clean("Line " + lineNumber(l)) === q,
  );
  searchNames ??= Object.fromEntries(
    entries.map(([name]) => [name, clean(englishStationName(name))]),
  );
  const normalizedEnglish = (name) => searchNames[name];
  const exact = (name) => clean(name) === q || normalizedEnglish(name) === q;
  const hits = entries
    .filter(
      ([n, s]) =>
        clean(n).includes(q) ||
        normalizedEnglish(n).includes(q) ||
        (s.hub === "plane" && (q.includes("机场") || q.includes("AIRPORT"))) ||
        (s.hub === "train" &&
          ["火车", "高铁", "火车站", "高铁站", "TRAIN", "RAILWAY"].includes(q)),
    )
    .sort(([a], [b]) => Number(exact(b)) - Number(exact(a)))
    .slice(0, 6);
  if (!match.length && !hits.length) return "";
  return (
    '<section class="transport-hits"><h3>' +
    t("地铁", "Metro") +
    "</h3>" +
    match.map(routeButton).join("") +
    hits
      .map(([n, s]) =>
        mark(
          n,
          esc(stationName(n)) +
            "<small>" +
            Object.keys(s.tables)
              .map((line) => esc(lineName(line)))
              .join(" · ") +
            "</small>",
        ),
      )
      .join("") +
    "</section>"
  );
}
export function railPicker(st) {
  return (
    btn(
      "line",
      "",
      t("全线", "All lines"),
      "rail-all" + (st.tab === "network" && !st.line ? " active" : ""),
    ) +
    lines
      .map((l) =>
        btn(
          "line",
          l,
          tag(l),
          "line-select" +
            (st.tab === "network" && l === st.line ? " active" : ""),
        ),
      )
      .join("")
  );
}
const hubGlyph = (s) =>
  s.hub ? icon(s.hub === "plane" ? "Plane" : "TrainFront", 16) : "";
export function networkPanel(st, places) {
  const l = st.line,
    n = st.station;
  if (n) {
    const s = stations[n],
      list = Object.keys(s.tables).sort(
        (a, b) => Number(b === l) - Number(a === l),
      );

    return (
      panelHeader(stationName(n), l || "all") +
      '<div class="station-info">' +
      list.map((k) => schedule(n, k, st.date)).join("") +
      feederPanel(n, places) +
      entranceList(s) +
      "</div>"
    );
  }
  if (l)
    return (
      panelHeader(lineName(l), "all") +
      '<div class="rail-stops">' +
      routes[l].names
        .map((name, i) =>
          mark(
            name,
            "<span>" +
              String(i + 1).padStart(2, "0") +
              "</span>" +
              hubGlyph(stations[name]) +
              esc(stationName(name)) +
              icon("ChevronRight", 14),
          ),
        )
        .join("") +
      "</div>"
    );
  return (
    panelHeader(t("合肥地铁", "Hefei Metro")) +
    '<div class="rail-group">' +
    lines.map(routeButton).join("") +
    '</div><p class="transport-source">© ' +
    url(
      "https://www.openstreetmap.org/copyright",
      t("OpenStreetMap 贡献者", "OpenStreetMap contributors"),
    ) +
    " · " +
    url(
      "https://map.amap.com/subway/index.html?city=3401",
      t("高德地铁", "Amap Metro"),
    ) +
    " · " +
    url(
      "https://www.metroman.cn/cities/hefei/stations",
      t("地铁通", "MetroMan"),
    ) +
    "</p>"
  );
}
const hubPaths = {
  plane: "M0 6V-5Q0-8 0-5M-6 1L0-2L6 1M-2 6L0 5L2 6",
  train:
    "M-4 2V-4Q-4-6 -2-6H2Q4-6 4-4V2Q4 4 2 4H-2Q-4 4 -4 2ZM-4-1H4M-2 4L-4 6M2 4L4 6M-2 1H-1.9M2 1H1.9",
};
const hubIcons = {};
export class TransitLayer {
  constructor(frame, choose, chooseStop) {
    this.chooseStop = chooseStop;
    this.choose = choose;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "city-transport";
    frame.append(this.canvas);
    this.extent = bounds(entries.map(([, s]) => s.p));
    this.dots = [];
  }
  set(st) {
    this.feeder =
      st.tab === "feeder" ? feederPath(st.feeder, st.boarding) : null;
    const next = st.tab === "network" ? st.station : "";
    if (next !== this.name) {
      this.canvas.classList.toggle("raised", !!next);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        this.canvas.animate(
          [
            {
              opacity: next ? 0.3 : 1,
              transform: "translateY(" + (next ? 6 : 0) + "px)",
            },
            {
              opacity: next ? 1 : 0.45,
              transform: "translateY(" + (next ? 0 : 5) + "px)",
            },
          ],
          { duration: 210, easing: "ease-out" },
        );
    }
    this.canvas.classList.toggle("raised", !!next || !!this.feeder);
    this.active = st.tab === "network" || !!this.feeder;
    this.line = st.tab === "network" ? st.line : "";
    this.name = next;
  }
  position() {
    const station = stations[this.name];
    return station.platforms?.[this.line] || station.p;
  }
  fit(view) {
    let rect = this.feeder ? bounds(this.feeder.points) : this.extent;
    if (this.name) {
      const anchors = [
        this.position(),
        ...(stations[this.name].halls || []).flatMap((h) => h.axis),
        ...(stations[this.name].exits || []).flatMap((e) => e.walk || [e.p]),
      ];
      rect = bounds(
        anchors.flatMap(([x, y]) => [
          [x - 17, y - 14],
          [x + 17, y + 14],
        ]),
      );
    } else if (this.line) {
      const nodes =
        routes[this.line].paths?.flat() ||
        points(this.line).map((n) => stations[n].p);
      if (nodes.length)
        rect = bounds(
          nodes.flatMap(([x, y]) => [
            [x - 165, y - 165],
            [x + 165, y + 165],
          ]),
        );
    }
    const pad = view.sidebarWidth(),
      v = view.v;
    const camera = fitView(rect, { ...v, w: v.w - pad }, true);
    camera.zoom = Math.min(
      this.name ? 5 : view.maxZoom,
      Math.max(view.minZoom, camera.zoom),
    );
    this.exitZoom = Math.min(0.67, camera.zoom * 0.92);
    if (this.feeder) {
      const [l, b, r, t] = rect;
      const zoom = Math.max(
        0.04,
        Math.min(
          Math.max(100, v.w - pad - 126) / (r - l),
          Math.max(95, v.h - 166) / (t - b),
          1.1,
        ),
      );
      view.moveTo(
        {
          cx: (l + r) / 2 - (pad - 18) / 2 / zoom,
          cy: (b + t) / 2 + 10 / zoom,
          zoom,
          tilt: 0,
          theta: 0,
        },
        true,
        420,
      );
      return;
    }
    camera.cx -= pad / 2 / camera.zoom;
    view.moveTo(camera, false);
  }
  at(x, y, onCampus) {
    const dist = (p) => Math.hypot(p.x - x, p.y - y);
    return this.dots
      .filter(
        (p) =>
          dist(p) < (onCampus ? 4 : this.active ? 13 : 10) ||
          (p.box &&
            p.box[0] <= x &&
            p.box[2] >= x &&
            p.box[1] <= y &&
            p.box[3] >= y),
      )
      .sort((a, b) => dist(a) - dist(b))[0];
  }
  hit(x, y, onCampus) {
    const target = this.at(x, y, onCampus);
    if (this.feeder && target) {
      this.chooseStop(target.id);
      return true;
    }
    if (target?.closed) return true;
    if (target?.exit && target.name === this.name) {
      this.focusExit(this.view, target.exit);
      return true;
    }
    if (target) {
      this.choose(target.name);
      return true;
    }
    return false;
  }
  focusExit(view, ref) {
    const e = stations[this.name]?.exits?.find(
      (x) => !x.closed && x.ref === ref,
    );
    if (!e) return;
    const zoom = Math.min(view.maxZoom, Math.max(view.v.zoom, 3.2));
    view.moveTo(
      {
        cx: e.p[0] - view.sidebarWidth() / 2 / zoom,
        cy: e.p[1],
        zoom,
        tilt: 0,
      },
      true,
      350,
    );
  }
  paintTracks(camera, c, overlay = false) {
    if (this.feeder) return;
    const { w, h, zoom } = camera,
      normal = !this.active;
    const dark = document.documentElement.dataset.theme === "dark";
    const { cx, cy, tilt } = camera,
      zy = zoom * Math.cos(tilt);
    c.save();
    c.translate(w / 2, h / 2);
    c.scale(zoom, -zy);
    c.translate(-cx, -cy);
    c.lineJoin = "round";
    c.lineCap = "round";
    for (const [name, s] of entries) {
      if (overlay ? name !== this.name : name === this.name) continue;
      if (
        !s.exits ||
        (this.line && !member(this.line, name)) ||
        zoom < (name === this.name ? this.exitZoom * 0.78 : 0.86)
      )
        continue;
      const [x, y] = s.p;
      if (
        Math.abs(x - cx) > w / (2 * zoom) + 520 ||
        Math.abs(y - cy) > h / (2 * zy) + 520
      )
        continue;
      const halls = s.halls || [
        { line: Object.keys(s.tables)[0], passageWidth: 5 },
      ];
      for (const { line, axis, width, passageWidth } of halls) {
        if (this.line && line !== this.line && name !== this.name) continue;
        if (!axis && !s.exits.some((e) => e.walk)) continue;
        c.save();
        c.strokeStyle = routes[line].color;
        c.globalAlpha = 0.3;
        c.lineCap = "butt";
        c.lineJoin = "bevel";
        const path = new Path2D();
        const add = (points) =>
          points.forEach(
            ([a, b], i) => void (i ? path.lineTo(a, b) : path.moveTo(a, b)),
          );
        c.lineWidth = passageWidth;
        if (axis) {
          const [[a, b], [u, v]] = axis,
            L = Math.hypot(u - a, v - b);
          const span = width - passageWidth,
            n = Math.max(1, Math.ceil(span / passageWidth));
          for (let j = 0; j <= n; j++) {
            const t = span * (j / n - 0.5),
              dx = (t * (v - b)) / L,
              dy = (t * (a - u)) / L;
            add([
              [a + dx, b + dy],
              [u + dx, v + dy],
            ]);
          }
        }
        for (const e of s.exits)
          if (!e.closed && e.walk && (!e.line || e.line === line)) add(e.walk);
        c.stroke(path);
        c.strokeStyle = "#929ca5";
        for (const e of s.exits)
          if (e.closed && e.walk) {
            c.beginPath();
            e.walk.forEach(
              ([x, y], i) => void (i ? c.lineTo(x, y) : c.moveTo(x, y)),
            );
            c.stroke();
          }
        c.restore();
      }
    }
    if (overlay) {
      c.restore();
      return;
    }
    tracks ??= createTracks();
    for (const {
      line,
      path,
      rect: [l, b, r, t],
    } of tracks) {
      const selected = line === this.line;
      if (
        l > cx + w / (2 * zoom) ||
        r < cx - w / (2 * zoom) ||
        b > cy + h / (2 * zy) ||
        t < cy - h / (2 * zy)
      )
        continue;
      const muted = normal || (this.line && !selected);
      const width = selected ? 5.8 : normal ? 3.6 : muted ? 2.8 : 3.8;
      c.globalAlpha = muted ? (normal ? 0.82 : 0.34) : 1;

      c.strokeStyle = dark ? "#0d2029" : "#fff";
      c.lineWidth = (width + 2) / zoom;
      c.stroke(path);
      c.strokeStyle = routes[line].color;
      c.lineWidth = width / zoom;
      c.stroke(path);
    }
    c.restore();
  }
  prepareExits(view, exclude, moving) {
    this.entrances = [];
    if (this.feeder) return;
    this.stationSpace = (view.nearRail[view.scope] || []).map((name) => {
      const [x, y] = view.proj(stations[name].p),
        half = 8 + (english ? stationName(name).length * 3.5 : name.length * 7);
      return [x - half, y - 35, x + half, y + 6];
    });
    const { zoom, w, h } = view.v;
    if (view.route || view.searchPins.length || view.showNews) return;
    const taken = view.controlsInside(view.frame).slice();
    if (this.name) {
      const [x, y] = view.proj(this.position());
      this.stationSpace.push([x - 36, y - 35, x + 36, y + 42]);
    }
    for (const [name, s] of entries) {
      if (!s.exits || (this.line && !member(this.line, name))) continue;
      const selected = this.name === name;
      if (zoom < (selected ? this.exitZoom : 1.16)) continue;
      const [x, y] = view.proj(s.platforms[this.line] || s.p);
      const place = (a, b, ref, facility, closed) => {
        if (zoom < 0.8) facility = null;
        const label = ref || t("出", "Exit"),
          width = Math.max(19, 8 + label.length * 7) + (facility ? 13 : 0);
        const box = [a - width / 2, b - 9, a + width / 2, b + 9];
        if (box[0] < 2 || box[1] < 2 || box[2] > w - 2 || box[3] > h - 2)
          return;
        if (
          Math.abs(a - x) < width / 2 + 12 &&
          b < y + 14 &&
          b > y - (selected ? 42 : 17)
        ) {
          if (!selected) return;
          const delta = (a < x ? -1 : 1) * (width / 2 + 20) - a + x;
          box[0] += delta;
          box[2] += delta;
          a += delta;
        }
        if (
          taken.some(
            ([l, t, r, d]) =>
              l < box[2] + 2 &&
              r > box[0] - 2 &&
              t < box[3] + 2 &&
              d > box[1] - 2,
          )
        )
          return;
        this.entrances.push({
          name,
          s,
          x: a,
          y: b,
          box,
          exit: ref || "出入口",
          label,
          facility,
          closed,
        });
        taken.push(box);
        exclude.push(box);
      };
      for (const e of s.exits || [])
        place(...view.proj(e.p), e.ref, e.facility, e.closed);
    }
  }
  paint(view, moving, exclude) {
    const { w, h, zoom } = view.v,
      cv = this.canvas,
      c = cv.getContext("2d"),
      d = moving ? 1 : Math.min(2, devicePixelRatio || 1);
    const normal = !this.active;
    const dark = document.documentElement.dataset.theme === "dark";
    this.dots = [];
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) {
      cv.width = Math.round(w * d);
      cv.height = Math.round(h * d);
    }
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, h);

    this.view = view;
    if (this.feeder) {
      this.dots = paintFeeder(c, view, this.feeder);
      return;
    }
    if (this.name) this.paintTracks(view.v, c, true);
    if (normal && (view.route || view.searchPins.length || view.showNews))
      return;
    const nearby = view.nearRail[view.scope] || [];
    const boxes = normal ? exclude.slice() : view.controlsInside(view.frame);
    if (!normal) boxes.push(...this.entrances.map((d) => d.box));
    if (!normal) for (const tag of view.campusTags || []) boxes.push(tag.rect);
    const clashes = ([l, t, r, b]) =>
      boxes.some(
        ([a, y, x, z]) => l < x + 3 && r > a - 3 && t < z + 3 && b > y - 3,
      );
    for (const [name, s] of entries) {
      if (this.line && !member(this.line, name)) continue;
      const [x, y] = view.proj(s.platforms?.[this.line] || s.p);
      if (
        x < 2 ||
        y < 2 ||
        x > w - 2 ||
        y > h - 2 ||
        (name !== this.name &&
          !nearby.includes(name) &&
          clashes([x - 5, y - 5, x + 5, y + 5]))
      )
        continue;
      const count = Object.keys(s.tables).length;
      this.dots.push({
        name,
        x,
        y,
        count,
        s,
        rank:
          name === this.name
            ? 1000
            : nearby.includes(name)
              ? 500
              : s.hub
                ? 200
                : terminals.has(name)
                  ? 50
                  : count,
      });
    }

    const sorted = this.dots.slice().sort((a, b) => b.rank - a.rank);
    for (const { name, x, y, s, count } of [...sorted].reverse()) {
      const key = this.line || Object.keys(s.tables)[0],
        focus = name === this.name;
      if (focus && !s.hub) {
        c.save();
        c.translate(x, y);
        c.fillStyle = "#fff";
        c.shadowColor = "#18314a42";
        c.shadowBlur = 7;
        c.shadowOffsetY = 2;
        c.beginPath();
        c.roundRect(-15, -32, 30, 29, 8);
        c.fill();
        c.shadowBlur = 0;
        c.beginPath();
        c.moveTo(-5, -5);
        c.lineTo(0, 1);
        c.lineTo(5, -5);
        c.fill();
        c.strokeStyle = "#c64d64";
        c.lineWidth = 2.3;
        c.lineCap = "round";
        for (const r of [8, 4.5]) {
          c.beginPath();
          c.moveTo(-r, -11);
          c.lineTo(-r, -17);
          c.arc(0, -17, r, Math.PI, Math.PI * 2);
          c.lineTo(r, -11);
          c.stroke();
        }
        c.fillStyle = "#c64d64";
        c.beginPath();
        c.roundRect(-2.5, -18, 5, 7, 1.4);
        c.fill();
        c.restore();
        continue;
      }
      const r = normal
        ? zoom < 0.175
          ? 2.3
          : 4.5
        : this.line || zoom > 0.087
          ? 4
          : count > 1
            ? 3.5
            : 2.1;
      c.beginPath();
      c.arc(x, y, r, 0, 2 * Math.PI);
      c.fillStyle = focus ? "#ea792b" : dark ? "#152b34" : "#fff";
      c.fill();
      c.strokeStyle = focus
        ? "#fff"
        : count > 1
          ? dark
            ? "#deefef"
            : "#263936"
          : routes[key].color;
      c.lineWidth = focus ? 3 : 1.7;
      c.stroke();
    }
    for (const { s, x, y } of sorted)
      if (s.hub) {
        c.save();
        c.translate(x, y);
        c.beginPath();
        c.arc(0, 0, 10, 0, Math.PI * 2);
        c.fillStyle = s.hub === "plane" ? "#364db4" : "#143e52";
        c.fill();
        c.lineWidth = 1.6;
        c.strokeStyle = "#fff";
        c.stroke();
        c.lineCap = "round";
        c.lineJoin = "round";
        c.fillStyle = "#fff";
        const hub = s.hub === "plane" ? "plane" : "train";
        hubIcons[hub] ??= new Path2D(hubPaths[hub]);
        c.stroke(hubIcons[hub]);
        c.restore();
      }
    for (const item of this.entrances) {
      const { x, y, box, label, facility } = item;
      c.save();
      c.font = "600 12px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 1;
      c.strokeStyle = item.closed ? "#879099" : "#407de2";
      c.fillStyle = item.closed ? "#9ca6ae" : "#689afa";
      c.beginPath();
      c.roundRect(box[0], box[1], box[2] - box[0], 18, 4);
      c.fill();
      c.stroke();
      c.fillStyle = "#fff";
      c.fillText(label, x + (facility ? 6 : 0), y + 0.5);
      if (facility) {
        c.translate(box[0] + 9, y);
        c.strokeStyle = "#fff";
        c.lineCap = "round";
        if (facility === "lift") {
          c.lineWidth = 1.4;
          c.strokeRect(-3, -3.5, 6, 7);
          c.beginPath();
          c.moveTo(-5, -4);
          c.lineTo(-5, 4);
          c.moveTo(5, -4);
          c.lineTo(5, 4);
          c.stroke();
          c.beginPath();
          c.moveTo(-2, -4.8);
          c.lineTo(0, -6.5);
          c.lineTo(2, -4.8);
          c.fill();
        } else {
          c.beginPath();
          c.arc(-2.6, -4, 1.6, 0, Math.PI * 2);
          c.fill();
          c.fillRect(-3.6, -1.5, 2, 3);
          c.lineWidth = 2.3;
          c.beginPath();
          c.moveTo(-5, 4);
          c.lineTo(-3, 4);
          c.lineTo(3, -1.5);
          c.lineTo(5, -1.5);
          c.stroke();
        }
      }
      c.restore();
      this.dots.push(item);
    }
    if (moving || (normal && zoom < 0.175 && !nearby.length)) return;
    c.font = '600 12px "Noto Sans CJK SC",sans-serif';
    c.textBaseline = "middle";
    c.textAlign = "left";
    for (const dot of sorted) {
      const { name, x, y, s, count } = dot,
        focus = name === this.name;
      if (
        !nearby.includes(name) &&
        !focus &&
        !s.hub &&
        !this.line &&
        zoom < 0.029 &&
        !terminals.has(name) &&
        count < 2
      )
        continue;
      if (normal && zoom < 0.175 && !nearby.includes(name)) continue;
      const title = stationName(name);
      c.font = focus
        ? 'bold 14px "Noto Sans CJK SC",sans-serif'
        : '600 12px "Noto Sans CJK SC",sans-serif';
      const tw = Math.max(
        focus ? 22 * count : 0,
        c.measureText(title).width + 14,
      );
      for (const [a, b] of focus
        ? [
            [x - tw / 2, y + 4],
            [x - tw / 2, y - 78],
            [x + 20, y - 27],
            [x - tw - 20, y - 27],
            [x + 20, y + 5],
            [x - tw - 20, y + 5],
            [x - tw / 2, y + 34],
          ]
        : [
            [x - tw / 2, y - 33],
            [x - tw / 2, y + 10],
            [x + 10, y - 11],
            [x - tw - 10, y - 11],
          ]) {
        const box = [a, b, a + tw, b + (focus ? 43 : 23)];
        if (a < 5 || b < 5 || a + tw > w - 5 || box[3] > h - 29 || clashes(box))
          continue;
        if (
          !focus &&
          !s.hub &&
          !terminals.has(name) &&
          sorted.some(
            (q) =>
              q !== dot &&
              q.x > a - 3 &&
              q.x < a + tw + 3 &&
              q.y > b - 3 &&
              q.y < b + 26,
          )
        )
          continue;
        if (focus) {
          c.save();
          c.textAlign = "center";
          c.font = 'bold 14px "Noto Sans CJK SC",sans-serif';
          c.strokeStyle = dark ? "#122630" : "white";
          c.lineWidth = 4;
          c.strokeText(title, a + tw / 2, b + 9);
          c.fillStyle = dark ? "#e1eaf0" : "#233244";
          c.fillText(title, a + tw / 2, b + 9);
          const badges = Object.keys(s.tables).sort(),
            start = a + tw / 2 - 11 * (badges.length - 1);
          c.font = "bold 12px sans-serif";
          badges.forEach((l, i) => {
            const x = start + i * 22;
            c.fillStyle = swatches[l];
            c.beginPath();
            c.roundRect(x - 10, b + 19, 20, 17, 5);
            c.fill();
            c.fillStyle = "#fff";
            c.fillText(lineNumber(l), x, b + 27.5);
          });
          c.restore();
          dot.box = box;
          boxes.push(box);
          break;
        }
        c.fillStyle = s.hub || dark ? "#172f46" : "#ffffffed";
        c.beginPath();
        c.roundRect(a, b, tw, 23, 6);
        c.fill();
        c.fillStyle = s.hub || dark ? "#eff7ff" : "#254b6e";
        c.fillText(title, a + 7, b + 11);
        dot.box = box;
        boxes.push(box);
        break;
      }
    }
  }
}
