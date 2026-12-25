import atlasRooms from "../../../../public/atlas/rooms.json";
import directory from "../data/directory.json";
import search from "../data/search.json";
import venue from "../data/venue.json";

type CampusRoom = {
  id: string;
  code: string;
  building: string;
  floor: string;
  aliases: string[];
};

const sites: Record<string, { key: string; name: string }> = directory;
function buildingName(id: string) {
  const override = venue.overrides[id as keyof typeof venue.overrides];
  return override && "name" in override ? override.name : sites[id].name;
}
const buildings = new Map(
  search.buildings.map((site) => [site.siteKey, site.names]),
);
const rooms = new Map<string, CampusRoom>();

// Match the interactive map's traced floors and its extra classrooms with schedules.
for (const [id, plan] of Object.entries(atlasRooms)) {
  const building = buildingName(id);
  const aliases = [plan.name, ...(buildings.get(sites[id].key) ?? [])];
  for (const [floor, level] of Object.entries(plan.floors)) {
    for (const code of Object.keys(level.rooms)) {
      rooms.set(code, { id, code, building, floor, aliases });
    }
  }
}
for (const { fid: id, code, floor, name, site } of venue.courseRooms) {
  const building = buildingName(id);
  rooms.set(code, { id, code, building, floor, aliases: [name, site] });
}

export const campusRooms: ReadonlyMap<string, CampusRoom> = rooms;

export function classroomRoomNames(building: string) {
  if (!/^[nw]\d+$/.test(building)) return [];
  const codes = [...campusRooms.values()]
    .filter((room) => room.id === building)
    .map((room) => room.code);
  const names = venue.courseRooms
    .filter((room) => room.fid === building)
    .map((room) => room.name);
  return [
    ...new Set([
      ...codes,
      ...names,
      ...codes.map((code) => code.replaceAll("-", "")),
    ]),
  ];
}
