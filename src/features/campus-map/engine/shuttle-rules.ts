import type { TransitTimetable } from "../server/transit";
import { english } from "./language";
import { displayName } from "./names";
import { toMinute } from "./service-calendar";
import schedule, { type SourceId, type StopReference } from "./services";

export type { TransitTimetable } from "../server/transit";

type StopId = string | number;
export type TransitTrip = TransitTimetable["trips"][string];
export type TimetableMeta = TransitTimetable["meta"][string];
export type Ride = Omit<TransitTrip, "route"> & {
  key: string;
  start: number;
  end: number;
  depart: string | null;
  arrive: string | null;
  route: number[];
  meta: TimetableMeta;
};
export type BoardingReference = {
  id: number;
  fid: string | null;
  label: string;
  detail: string;
  source?: SourceId;
  out: number[];
  in: number[];
};
export type ShuttleRide = {
  key: string;
  from: number;
  to: number;
  dest: string;
  depart: string;
};
export type UpcomingShuttle = { fid: string; rides: ShuttleRide[] };

export const { campusForStop, stopByCampus, stops, stopOptions, services } =
  schedule;
const stopNames: Record<string, string> = {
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
const stopDetails: Record<string, string> = {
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
export const busStopName = (name: string) =>
  english && name ? stopNames[name] || displayName(name) : name;
export const busStopDetail = (detail: string) =>
  english ? stopDetails[detail] || detail : detail;
export function stopInfo(id: StopId, table = ""): StopReference {
  const row = schedule.stopInfo[id];
  return row?.[table] || row?.default || ["", null, ""];
}
export const routeLabel = (id: StopId, table: string) =>
  stopInfo(id, table)[4] || stops[id];
export function datedLabel(bus: TransitTimetable, date: string, id: StopId) {
  const labels = new Set<string>();
  const pattern = bus.dates[date]?.[0];
  if (pattern === undefined) return stops[id];
  for (const key of bus.patterns[pattern] || []) {
    const trip = bus.trips[key];
    if (bus.routes[trip.route].includes(+id))
      labels.add(routeLabel(id, trip.table));
  }
  return labels.size === 1 ? [...labels][0] : stops[id];
}
export function rideStop(
  ride: Pick<Ride, "route" | "table">,
  i: number,
): StopReference {
  const { route, table } = ride;
  return (
    schedule.directionStops[route[i - 1] + "-" + route[i]] ||
    stopInfo(route[i], table)
  );
}
// Resolve the physical reference per dated trip before grouping a campus's stops.
export function boardingReferences(
  bus: TransitTimetable,
  date: string,
  campus: string,
): BoardingReference[] {
  const pattern = bus.dates[date];
  if (!pattern) return [];
  const groups = new Map<string, BoardingReference>();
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
      let group = groups.get(key);
      if (!group) {
        group = { id, fid, label, detail, source, out: [], in: [] };
        groups.set(key, group);
      }
      const last = route[route.length - 1];
      if (
        i < route.length - 1 &&
        campusForStop[last] !== campus &&
        !group.out.includes(last)
      )
        group.out.push(last);
      if (
        i > 0 &&
        campusForStop[route[0]] !== campus &&
        !group.in.includes(route[0])
      )
        group.in.push(route[0]);
    }
  }
  return [...groups.values()].sort((a, b) => a.id - b.id);
}
export function rideOptions(
  bus: TransitTimetable,
  date: string,
  a: StopId,
  b: StopId,
): Ride[] {
  const d = bus.dates[date];
  if (!d || a === b || campusForStop[a] === campusForStop[b]) return [];
  const out: Ride[] = [];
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
export function nextTrip(list: readonly Ride[], time: string) {
  return (
    list.find((r) => r.depart && r.depart >= time) ||
    list.find((r) => r.depart == null) ||
    null
  );
}

export function upcomingShuttles(
  bus: TransitTimetable,
  date: string,
  time: string,
): UpcomingShuttle[] {
  const pattern = bus.dates[date]?.[0];
  if (pattern === undefined) return [];
  const now = toMinute(time);
  const byStop = new Map<string, Map<string, ShuttleRide>>();
  for (const key of bus.patterns[pattern] || []) {
    const trip = bus.trips[key],
      route = bus.routes[trip.route];
    for (let i = 0; i < route.length - 1; i++) {
      const depart = trip.times[i],
        wait = toMinute(depart) - now;
      if (!depart || wait < 0 || wait > 30) continue;
      const from = route[i],
        to = route[route.length - 1],
        fid = rideStop({ route, table: trip.table }, i)[1];
      if (!fid || campusForStop[from] === campusForStop[to]) continue;
      let lines = byStop.get(fid);
      if (!lines) {
        lines = new Map();
        byStop.set(fid, lines);
      }
      const line = route.slice(i).join("-");
      const prior = lines.get(line);
      if (!prior || depart < prior.depart)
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
