import mapDirectory from "../data/directory.json";
import type { MapData, MapInput, MapState, RoomEntry } from "./atlas-types";
import { mealServices } from "./meals";
import { applyDirectory, projectDate } from "./places";
import { recordStore } from "./records";
import schedule from "./services";
import { areaOrder, clean, snapshot } from "./ui";
import policy from "./venue-data";
import { applyVenues } from "./venue-model";

export function createSession(input: MapInput) {
  const assets = {
    ...input,
    directory: structuredClone(mapDirectory),
    news: [],
  };
  applyVenues(assets);
  const {
    campuses,
    aliases,
    related: articleIndex,
    news,
  } = applyDirectory(assets);
  const db: MapData = {
    ...assets,
    campuses,
    transit: {
      dates: {},
      patterns: [],
      trips: {},
      routes: {},
      meta: {},
      key: "",
    },
  };
  const { campuses: C, rooms: R, lite } = db;
  const records = recordStore(db, news, articleIndex);

  const all = areaOrder.flatMap((k) => C[k].features.filter((f) => !f.hidden));
  const facets = new Map(all.map((f) => [f.id, f]));
  for (const [id, host] of Object.entries(db.contained)) {
    const child = facets.get(id),
      building = facets.get(host);
    if (
      child?.kind !== "poi" ||
      child.parent ||
      building?.kind !== "building" ||
      building.campus !== child.campus
    )
      continue;
    child.parent = host;
    if (!building.anonymous) child.location ||= building.name;
  }
  for (const { building, place } of mealServices) {
    if (!building || !place) continue;
    const hall = facets.get(building),
      restaurant = facets.get(place);
    if (!restaurant || !hall) continue;
    restaurant.parent = building;
    hall.restaurants ??= [];
    hall.restaurants.push(place);
  }
  function campusOf(fid: string) {
    const feature = facets.get(fid);
    if (!feature) throw new Error("Unknown classroom building " + fid);
    return feature.campus;
  }
  const entries: RoomEntry[] = Object.entries(R).flatMap(([fid, b]) =>
    Object.entries(b.floors).flatMap(([floor, m]) =>
      Object.keys(m.rooms).map((code) => ({
        fid,
        code,
        floor,
        key: clean(code),
        campus: campusOf(fid),
      })),
    ),
  );
  entries.push(
    ...policy.courseRooms.map((e) => ({
      ...e,
      key: clean(e.code),
      campus: campusOf(e.fid),
      scheduleOnly: true,
    })),
  );
  const byRoom = new Map(entries.map((e) => [e.key, e]));
  if (byRoom.size !== entries.length)
    throw new Error("Duplicate normalized room code");
  const st: MapState = {
    line: "",
    station: "",
    tripReturn: null,
    feeder: "",
    boarding: "",
    aed: false,
    mode: lite ? "2d" : "3d",
    preferred: lite ? "2d" : "3d",
    campus: areaOrder[0],
    scope: "all",
    tab: "places",
    selected: "",
    room: "",
    floor: "",
    newsFilter: "stories",
    topic: "全部",
    story: "",
    spread: "",
    date: snapshot,
    time: projectDate(new Date())[1],
    filter: "all",
    query: "",
    ...schedule.defaultTrip,
    rideKey: "",
    stopIdx: null,
    layers: {
      labels: true,
      gates: true,
      service: true,
      notices: true,
      candidates: false,
    },
    savedPlace: null,
  };

  return {
    db,
    st,
    all,
    facets,
    entries,
    byRoom,
    records,
    news,
    aliases,
    articleIndex,
  };
}
