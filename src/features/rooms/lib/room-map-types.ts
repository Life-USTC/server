export type RoomMapMatch = {
  code: string;
  building: string;
  floor: string;
  name: string | null;
};

export function roomMatchDescription(room: RoomMapMatch, floorName: string) {
  return [room.name, room.building, floorName.replace("{floor}", room.floor)]
    .filter(Boolean)
    .join(" · ");
}

export function splitRoomLabels(value: string | null | undefined) {
  return (value ?? "")
    .split(/[,，、;；]/u)
    .map((room) => room.trim())
    .filter(
      (room, index, rooms) => room.length > 0 && rooms.indexOf(room) === index,
    );
}
