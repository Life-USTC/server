import { englishHours } from "./hours-copy.js";
import { english, t as translate } from "./language.js";
import { mealsAt } from "./meals.js";
import { displayName } from "./names.js";
import schedule from "./services.js";
import policy from "./venue-data.js";
import { calendarPolicy, publishedWindow } from "./venue-model.js";
// All time strings are local civil time in Asia/Shanghai. No browser timezone conversion.
export const wd = (date) => new Date(date + "T00:00:00Z").getUTCDay();
export const between = (d, a, b) => !!d && d >= a && d <= b;
const dayInfo = (d) => schedule.calendar[d];
export const isSummer = (d) => !!dayInfo(d)?.summer;
export const examDay = (d) => !!dayInfo(d)?.exam;
export const isExam = (d, t) =>
  !!dayInfo(d)?.examFrom && t >= dayInfo(d).examFrom;
export const isHoliday = (d) => !!dayInfo(d)?.holiday;
export const withinSnapshot = (d) => !!dayInfo(d);
export const toMinute = (t) =>
  t == null ? Infinity : +t.slice(0, 2) * 60 + +t.slice(-2);
const englishDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
export const niceDate = (d) =>
  english
    ? englishDate.format(new Date(d + "T00:00:00Z"))
    : Number(d.slice(5, 7)) + " 月 " + Number(d.slice(-2)) + " 日";
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const weekText = (d) =>
  english ? weekdays[wd(d)] : "周" + "日一二三四五六"[wd(d)];
export const compactDate = (d) => d.slice(5).replace("-", "/");
export const onDay = (d, t, from, to) =>
  d + "T" + t >= from && d + "T" + t <= to;
export const { campusForStop, stopByCampus, stops, stopOptions, services } =
  schedule;
const stopNames = {
  东区: "East Campus",
  西区: "West Campus",
  北区: "North Campus",
  南区: "South Campus",
  先研院: "Institute of Advanced Technology",
  高新区: "Gaoxin Campus",
  高新南门: "Gaoxin South Gate",
  东区校车站: "East Campus Shuttle Stop",
  西区校车站: "West Campus Shuttle Stop",
  北区南门对面: "Opposite North Campus South Gate",
  北区南门旁: "Beside North Campus South Gate",
  华罗庚像西侧下客点: "Drop-off west of the Hua Luogeng statue",
  先研院附近: "Near the Institute of Advanced Technology",
  高新体育馆校车站: "Gaoxin Gym Shuttle Stop",
  高新体育馆: "Gaoxin Gym",
  师生活动中心南侧: "South of the Student and Faculty Activity Center",
  太湖路教学楼东侧: "East of the Taihu Road Teaching Building",
  国金院北门: "International Institute of Finance North Gate",
  高新南门校车站: "Gaoxin South Gate Shuttle Stop",
};
const stopDetails = {
  "一教西侧，下穿隧道北侧。":
    "West of the First Teaching Building, north of the underpass.",
  "国金院班车在北门乘车。门点供辨认，具体停车位置以现场为准。":
    "Board the International Institute of Finance shuttle at the North Gate. Check where the bus stops on site.",
  "请在站牌处核对乘车方向。": "Check the direction on the stop sign.",
  "黄山路南侧，北区正门对面。":
    "On the south side of Huangshan Road, across from the North Campus main gate.",
  "仅标至园区，具体站台待核实。":
    "The marker shows the campus area. The exact stop has yet to be confirmed.",
  "该版时刻表只标校区。适用乘车点请核对原通知。":
    "The timetable names only the campus. Check the original notice for the stop.",
  "上车点在高新体育馆与学生食堂 A 区之间的天桥下。":
    "Board below the footbridge between Gaoxin Gym and Canteen A.",
  "研考加班车临时乘车点，仅标出参照建筑。":
    "Temporary stop for graduate entrance exam shuttles. The marker shows the reference building.",
  "8 月试运行公告所列站台。地图标出教学楼，新表未附精确坐标。":
    "Stop named in the August trial notice. The marker shows the teaching building because the new timetable gives no precise location.",
  "烟墩路北门附近，具体站牌待核实。":
    "Near the North Gate on Yandun Road. The exact stop has yet to be confirmed.",
  "师生活动中心南侧，校内上车。":
    "Board inside the campus, south of the Student and Faculty Activity Center.",
  "往西区在黄山路北侧，停车位置为示意。":
    "For West Campus, board on the north side of Huangshan Road. The marker is approximate.",
  "东区西大门入校，沿中直路直行，在华罗庚像西侧路口前靠右下车。":
    "Enter East Campus via the West Gate and continue along Zhongzhi Road. Alight on the right before the junction west of the Hua Luogeng statue.",
  "仅示意经过先研院附近，站台未核实。":
    "The route passes near the Institute of Advanced Technology. The exact stop has yet to be confirmed.",
};
export const busStopName = (name) =>
  english && name ? stopNames[name] || displayName(name) : name;
export const busStopDetail = (detail) =>
  english ? stopDetails[detail] || detail : detail;
export function stopInfo(id, table = "") {
  const row = schedule.stopInfo[id];
  return row?.[table] || row?.default || ["", null, ""];
}
export const routeLabel = (id, table) => stopInfo(id, table)[4] || stops[id];
export function datedLabel(bus, date, id) {
  const labels = new Set();
  for (const key of bus.patterns[bus.dates[date]?.[0]] || []) {
    const trip = bus.trips[key];
    if (bus.routes[trip.route].includes(+id))
      labels.add(routeLabel(id, trip.table));
  }
  return labels.size === 1 ? [...labels][0] : stops[id];
}
export function rideStop(ride, i) {
  const { route, table } = ride;
  return (
    schedule.directionStops[route[i - 1] + "-" + route[i]] ||
    stopInfo(route[i], table)
  );
}
// Resolve the physical reference per dated trip before grouping a campus's stops.
export function boardingReferences(bus, date, campus) {
  const pattern = bus.dates[date];
  if (!pattern) return [];
  const groups = new Map();
  for (const key of bus.patterns[pattern[0]]) {
    const trip = bus.trips[key],
      route = bus.routes[trip.route];
    for (let i = 0; i < route.length; i++) {
      const id = +route[i];
      if (campusForStop[id] !== campus) continue;
      const [label, fid, detail, source] = rideStop(
        { route, table: trip.table },
        i,
      );
      const key = id + "|" + (fid || label);
      if (!groups.has(key))
        groups.set(key, { id, fid, label, detail, source, out: [], in: [] });
      const g = groups.get(key);
      if (
        i < route.length - 1 &&
        campusForStop[route.at(-1)] !== campus &&
        !g.out.includes(+route.at(-1))
      )
        g.out.push(+route.at(-1));
      if (
        i > 0 &&
        campusForStop[route[0]] !== campus &&
        !g.in.includes(+route[0])
      )
        g.in.push(+route[0]);
    }
  }
  return [...groups.values()].sort((a, b) => a.id - b.id);
}
export function rideOptions(bus, date, a, b) {
  const d = bus.dates[date];
  if (!d || a === b || campusForStop[a] === campusForStop[b]) return [];
  const out = [];
  for (const key of bus.patterns[d[0]]) {
    const t = bus.trips[key],
      route = bus.routes[t.route];
    const start = route.indexOf(+a),
      end = route.indexOf(+b);
    if (start < 0 || end <= start) continue;
    const depart = t.times[start],
      arrive = t.times[end];
    out.push({
      ...t,
      key,
      start,
      end,
      depart,
      arrive,
      route,
      meta: bus.meta[t.table],
    });
  }
  return out.sort(
    (x, y) =>
      toMinute(x.depart) - toMinute(y.depart) ||
      toMinute(x.times[0]) - toMinute(y.times[0]),
  );
}
export function nextTrip(list, time) {
  return (
    list.find((r) => r.depart && r.depart >= time) ||
    list.find((r) => r.depart == null) ||
    null
  );
}

// One source may affect only a service or part of a building. A timetable never implies physical access.
import { exhibits, notices } from "./notice-data.js";

export { exhibits, notices };
export const showPhase = (e, d) =>
  d < e.start
    ? translate("尚未开展", "Upcoming")
    : !e.end
      ? translate("结束日期未公布", "End date unannounced")
      : d > e.end
        ? translate("展期结束", "Exhibition ended")
        : translate("展期内", "Exhibition open");
export const appliesAt = (n, d, t) =>
  n.windows
    ? n.windows.some(([a, b]) => d + "T" + t >= a && d + "T" + t < b)
    : onDay(d, t, n.start, n.end);
export const visibleNotices = (d, t, id = null) =>
  notices.filter((n) => (!id || n.ids.includes(id)) && appliesAt(n, d, t));
export function openSlot(t, spans) {
  return spans.some(([start, end]) => t >= start && t < end);
}
function hours(title, d, t, spans, source, extra = "", opts = {}) {
  const at = openSlot(t, spans);
  const early = spans.length && t < spans[0][0];
  const closedForEntry = at && opts.stop && t >= opts.stop;
  const state = closedForEntry
    ? translate("已停止入馆", "Last entry has passed")
    : at
      ? translate("开放时段内", "Within opening hours")
      : early
        ? translate("尚未开放", "Opens later")
        : spans.length
          ? translate("开放时段外", "Outside opening hours")
          : translate("当天不开放", "Closed on this date");
  return {
    title,
    state,
    periods: spans,
    kind: closedForEntry ? "alert" : at ? "ok" : "muted",
    detail: [spans.map((s) => s.join("–")).join(translate("、", ", ")), extra]
      .filter(Boolean)
      .join(" · "),
    source,
  };
}
const info = (title, state, detail, source, kind = "muted") => ({
  title,
  state,
  detail,
  source,
  kind,
});
export function availability(f, d, t, room = "", floor = "") {
  const rows = venueHours(f, d, t, room, floor);
  return english ? rows.map(englishHours) : rows;
}
function venueHours(f, d, t, room, floor) {
  const id = f.id,
    day = wd(d),
    summer = isSummer(d),
    rows = [];
  const dated = calendarPolicy(id, d, t, room, floor);
  if (dated) return [dated];
  const meals = mealsAt(id, d);
  if (meals.length) return meals;
  const closure = visibleNotices(d, t, id).find((n) => n.tag === "交通");
  if (closure)
    return [
      info(
        translate("通行提示", "Access notice"),
        translate("临时管控", "Temporary restrictions"),
        closure.body,
        closure.source,
        "alert",
      ),
    ];
  const span = schedule.table[id]?.find(
    (v) =>
      v.from <= d && d <= v.until && (!v.weekdays || v.weekdays.includes(day)),
  );
  if (span)
    return schedule.records[span.ref].map((item) => {
      if (!item.periods) return item;
      const active = hours(
        item.title,
        d,
        t,
        item.periods,
        item.source,
        "",
        item,
      );
      if (item.booking)
        active.state = openSlot(t, item.periods)
          ? translate("预约时段内", "Within booking hours")
          : translate("预约时段外", "Outside booking hours");
      return { ...item, state: active.state, kind: active.kind };
    });

  const window = publishedWindow(
    id,
    d,
    !withinSnapshot(d) || isHoliday(d) || summer,
  );
  if (window) {
    const value =
      window.periods?.map((p) => p.join("–")).join(translate("、", ", ")) ||
      window.state;
    return [
      {
        title: window.label,
        state: window.state || translate("参考时间", "Reference hours"),
        detail: value,
        kind: "muted",
        source: null,
        periods: window.periods,
        confidence: window.confidence,
      },
    ];
  }
  const routine = policy.teachingHours;
  if (
    withinSnapshot(d) &&
    routine?.targets.includes(id) &&
    !summer &&
    !isHoliday(d) &&
    !examDay(d)
  )
    return [
      {
        ...routine,
        kind: "muted",
        state: translate(
          "教学楼作息参考",
          "Teaching building hours for reference",
        ),
      },
    ];
  if (f.gateReported)
    return [
      info(
        translate("通行条件", "Access"),
        translate("待核实", "Unconfirmed"),
        translate(
          "校方资料提到此侧门区，未确认门禁时段、通行方向和具体入口位置。",
          "University sources mention this side gate area. Hours, travel direction and exact entrance are unconfirmed.",
        ),
        f.gateSource || "gateRoad",
      ),
    ];
  if (f.hoursTag) {
    const m = /^(?:(Mo-Su|Sa-Su) )?(\d\d?):(\d\d)\s*-\s*(\d\d?):(\d\d)$/.exec(
      f.hoursTag,
    );
    if (
      m &&
      (m[1] !== "Sa-Su" || [0, 6].includes(day)) &&
      !isHoliday(d) &&
      !summer
    )
      return [
        hours(
          translate("社区记录", "Community report"),
          d,
          t,
          [
            [
              m[2].padStart(2, "0") + ":" + m[3],
              m[4].padStart(2, "0") + ":" + m[5],
            ],
          ],
          "osm",
          translate(
            "非校方时间，出发前请确认",
            "Unofficial hours. Check before leaving.",
          ),
        ),
      ];
  }
  return [];
}

export function upcomingShuttles(bus, date, time) {
  const now = toMinute(time),
    byStop = new Map();
  for (const key of bus.patterns[bus.dates[date]?.[0]] || []) {
    const trip = bus.trips[key],
      route = bus.routes[trip.route];
    for (let i = 0; i < route.length - 1; i++) {
      const depart = trip.times[i],
        wait = toMinute(depart) - now;
      if (wait < 0 || wait > 30) continue;
      const from = route[i],
        to = route.at(-1),
        fid = rideStop({ route, table: trip.table }, i)[1];
      if (!fid || campusForStop[from] === campusForStop[to]) continue;
      if (!byStop.has(fid)) byStop.set(fid, new Map());
      const lines = byStop.get(fid),
        line = route.slice(i).join("-");
      if (!lines.has(line) || depart < lines.get(line).depart)
        lines.set(line, {
          key,
          from,
          to,
          dest: routeLabel(to, trip.table),
          depart,
        });
    }
  }
  return [...byStop].map(([fid, lines]) => ({
    fid,
    rides: [...lines.values()].sort((a, b) => a.depart.localeCompare(b.depart)),
  }));
}
