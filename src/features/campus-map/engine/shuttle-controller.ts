import type { MapData, MapFeature, MapState } from "./atlas-types";
import { t as translate } from "./language";
import {
  boardingReferences,
  busStopName,
  campusForStop,
  datedLabel,
  nextTrip,
  type Ride,
  rideOptions,
  rideStop,
  routeLabel,
  stopByCampus,
  stopOptions,
  type TransitTimetable,
} from "./rules";

export type ShuttleControllerContext = {
  B: TransitTimetable;
  st: MapState;
  C: MapData["campuses"];
  facets: ReadonlyMap<string, MapFeature>;
  resetQuery(): void;
  normalSheet(): void;
  render(action: "focus" | "reset"): void;
  pick(fid: string): void;
  setPlace(fid: string, room: string, preserve: boolean): boolean;
  toast(message: string): void;
};
type StopDeparture = {
  line: string;
  from: number;
  to: number;
  key: string;
  depart: string | null;
  rank: string;
  via: string;
};

export function shuttleController({
  B,
  st,
  C,
  facets,
  resetQuery,
  normalSheet,
  render,
  pick,
  setPlace,
  toast,
}: ShuttleControllerContext) {
  function getOptions() {
    return rideOptions(B, st.date, st.from, st.to);
  }
  function selectedTrip(rows = getOptions()) {
    return (
      rows.find((r) => r.key === st.rideKey) || nextTrip(rows, st.time) || null
    );
  }
  function openTransit(a: number, b: number, rideKey = "") {
    if (st.tab === "places" && st.selected)
      st.savedPlace = { fid: st.selected, room: st.room };
    st.story = "";
    st.spread = "";
    st.from = +a;
    st.to = +b;
    st.tab = "bus";
    st.mode = st.preferred;
    st.stopIdx = null;
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.rideKey = rideKey;
    st.tripReturn = null;
    resetQuery();
    normalSheet();
    render("reset");
  }
  function travel(f: MapFeature) {
    const ref = boardingReferences(B, st.date, f.campus).find(
      (v) => v.fid === f.id,
    );
    if (!ref && (f.kind === "stop" || f.publicStop)) return pick(f.id);
    const sid = ref?.id || stopByCampus[f.campus];
    if (!sid) return openTransit(st.from, st.to);
    const depart = !!ref || f.kind === "stop";
    const pairs = stopOptions.map((k) => (depart ? [sid, k] : [k, sid]));
    const choices = pairs
      .map(([a, b]) => ({ a, b, rows: rideOptions(B, st.date, a, b) }))
      .filter((v) => v.rows.length);
    const best = choices.sort((a, b) =>
      (nextTrip(a.rows, st.time)?.depart || "99").localeCompare(
        nextTrip(b.rows, st.time)?.depart || "99",
      ),
    )[0];
    const destination =
      best?.b ?? stopOptions.find((k) => campusForStop[k] !== f.campus);
    if (destination !== undefined) openTransit(best?.a ?? sid, destination);
  }
  const stopName = (id: number) => busStopName(datedLabel(B, st.date, id));
  function departuresAt(fid: string | null) {
    const results = new Map<string, StopDeparture>();
    for (const key of B.patterns[B.dates[st.date]?.[0]] || []) {
      const t = B.trips[key],
        route = B.routes[t.route];
      for (let i = 0; i < route.length - 1; i++) {
        const from = route[i],
          to = route.at(-1);
        if (
          rideStop({ route, table: t.table }, i)[1] !== fid ||
          to === undefined ||
          campusForStop[from] === campusForStop[to]
        )
          continue;
        const depart = t.times[i];
        const originTime = t.times[0];
        const rank = depart
          ? (depart >= st.time ? "0" : "1") + depart
          : "2" +
            (originTime && originTime >= st.time ? "0" : "1") +
            originTime;
        const line = route.join("-");
        const current = results.get(line);
        if (!current || current.rank > rank)
          results.set(line, {
            line,
            from,
            to,
            key,
            depart,
            rank,
            via: route
              .map((k) => busStopName(routeLabel(k, t.table)))
              .join(" → "),
          });
      }
    }
    return [...results.values()].sort((a, b) => a.rank.localeCompare(b.rank));
  }
  function jumpStop(i: number) {
    const ride = selectedTrip();
    if (!ride || !ride.route[i]) return;
    render(setStop(i, ride));
  }
  function setStop(i: number, ride: Ride) {
    const sid = ride.route[i],
      k = campusForStop[sid],
      ref = rideStop(ride, i)[1];
    st.stopIdx = i;
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.filter = "all";
    if (C[k]?.features) {
      st.campus = k;
      st.scope = k;
      st.mode = st.preferred;
      if (ref && facets.has(ref)) setPlace(ref, "", true);
    } else {
      st.mode = st.preferred;
      st.stopIdx = null;
      toast(
        translate(
          "仅标出园区方位，未收录校内三维建筑。",
          "The marker shows the campus area. A 3D model is unavailable here.",
        ),
      );
    }
    return ref ? "focus" : "reset";
  }
  return {
    openTransit,
    stopName,
    departuresAt,
    jumpStop,
    setStop,
    getOptions,
    selectedTrip,
    travel,
  };
}
