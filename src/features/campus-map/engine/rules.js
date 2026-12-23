import { mealsAt, mealTargets } from "./meals.js";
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
export const niceDate = (d) =>
  Number(d.slice(5, 7)) + " 月 " + Number(d.slice(-2)) + " 日";
export const weekText = (d) => "周" + "日一二三四五六"[wd(d)];
export const compactDate = (d) => d.slice(5).replace("-", "/");
export const onDay = (d, t, from, to) =>
  d + "T" + t >= from && d + "T" + t <= to;
export const { campusForStop, stopByCampus, stops, stopOptions, services } =
  schedule;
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
    ? "尚未开展"
    : !e.end
      ? "结束日期未公布"
      : d > e.end
        ? "展期结束"
        : "展期内";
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
    ? "已停止入馆"
    : at
      ? "开放时段内"
      : early
        ? "尚未开放"
        : spans.length
          ? "开放时段外"
          : "当天不开放";
  return {
    title,
    state,
    periods: spans,
    kind: closedForEntry ? "alert" : at ? "ok" : "muted",
    detail: [spans.map((s) => s.join("–")).join("、"), extra]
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
  const id = f.id,
    day = wd(d),
    summer = isSummer(d),
    rows = [];
  const dated = calendarPolicy(id, d, t, room, floor);
  if (dated) return [dated];
  const meals = mealsAt(id, d);
  if (meals.length) return meals;
  if (!withinSnapshot(d))
    return [
      info(
        "当日安排",
        "未收录",
        "请查看学校当前公告。原型不将快照外的日期推算为开放或停运。",
        null,
      ),
    ];
  const closure = visibleNotices(d, t, id).find((n) => n.tag === "交通");
  if (closure)
    return [
      info("通行提示", "临时管控", closure.body, closure.source, "alert"),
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
        active.state = openSlot(t, item.periods) ? "预约时段内" : "预约时段外";
      return { ...item, state: active.state, kind: active.kind };
    });

  const window = publishedWindow(id, d, isHoliday(d) || summer);
  if (window) {
    const value =
      window.periods?.map((p) => p.join("–")).join("、") || window.state;
    return [
      {
        title: window.label,
        state: window.state || "参考时间",
        detail: value,
        kind: "muted",
        source: null,
        periods: window.periods,
        confidence: window.confidence,
      },
    ];
  }
  const routine = policy.teachingHours;
  if (routine?.targets.includes(id) && !summer && !isHoliday(d) && !examDay(d))
    return [{ ...routine, kind: "muted", state: "教学楼作息参考" }];
  if (f.gateReported)
    return [
      info(
        "通行条件",
        "待核实",
        "校方资料提到此侧门区，未确认门禁时段、通行方向和具体入口位置。",
        f.gateSource || "gateRoad",
      ),
    ];
  if (f.cat === "gate")
    return [
      info(
        "进出规则",
        f.limit ? "有限制标记" : "通行时间待核实",
        f.limit
          ? "开放数据将此处标为受限、专用或单向通行，请勿据此通行。"
          : "有门点或通道记录，人员资格、开放方向和时间尚未核实。",
        null,
      ),
    ];
  if (f.cat === "class" || policy.classroomIndex.includes(id))
    return [
      info(
        "教室开放",
        "时段待核实",
        "已收录的位置不能说明教室空闲。上课、考试与临时借用以教务安排为准。",
        "catalog",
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
          "社区记录",
          d,
          t,
          [
            [
              m[2].padStart(2, "0") + ":" + m[3],
              m[4].padStart(2, "0") + ":" + m[5],
            ],
          ],
          "osm",
          "非校方时间，出发前请确认",
        ),
      ];
    return [
      info(
        "社区资料",
        "营业时间待核实",
        "有社区时间标记，缺少同期校方确认。可查看原始记录。",
        null,
      ),
    ];
  }
  return [
    info("开放时间", "待核实", "暂无适用于该地点和日期的开放时间记录。", null),
  ];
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
