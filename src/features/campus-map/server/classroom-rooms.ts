import atlasRooms from "../../../../public/atlas/rooms.json";
import venue from "../data/venue.json";

const plans: Record<string, { floors: Record<string, { rooms: object }> }> =
  atlasRooms;

export function classroomRoomNames(building: string) {
  if (!/^[nw]\d+$/.test(building)) return [];
  const scheduleRooms = venue.courseRooms.filter(
    (room) => room.fid === building,
  );
  const codes = [
    ...Object.values(plans[building]?.floors ?? {}).flatMap((floor) =>
      Object.keys(floor.rooms),
    ),
    ...scheduleRooms.map((room) => room.code),
  ];
  return [
    ...new Set([
      ...codes,
      ...scheduleRooms.map((room) => room.name),
      ...codes.map((code) => code.replaceAll("-", "")),
    ]),
  ];
}
