import type { MapData, MapFeature, RoomEntry } from "./atlas-types";

type FloorNumber = string | number | null | undefined;
type FloorPlace = Pick<MapFeature, "id" | "kind" | "lv" | "level">;
type FloorStory = {
  rooms: readonly string[];
  levels?: Readonly<Record<string, string | number>>;
};

// A published floor is useful without a plan. A room number by itself is not evidence.
export function levelNumber(label: string) {
  const match = /^(\d+)F(?:｜|$)/.exec(label);
  return match?.[1] || "";
}
export function profileLevel(
  db: Pick<MapData, "profiles">,
  f: FloorPlace | null | undefined,
  number: FloorNumber,
) {
  if (!number || !f || f.kind !== "building" || !f.lv || +number > f.lv)
    return false;
  return !!db.profiles[f.id]?.list?.some(
    (v) => levelNumber(v) === String(number),
  );
}
export function planLevel(
  db: Pick<MapData, "rooms">,
  f: Pick<FloorPlace, "id"> | null | undefined,
  number: FloorNumber,
) {
  const plans = f && db.rooms[f.id];
  return !!plans && number != null && Object.hasOwn(plans.floors, number);
}
export function mapLevel(
  f: Pick<FloorPlace, "id" | "level"> | null | undefined,
  story: FloorStory | null | undefined,
  roomIndex: ReadonlyMap<string, Pick<RoomEntry, "fid" | "floor">>,
  explicit: string | null | undefined,
  byId: ReadonlyMap<string, unknown>,
) {
  if (!f) return "";
  if (explicit) return explicit;
  if (f.level) return String(f.level);
  if (!story) return "";
  if (story.levels?.[f.id]) return String(story.levels[f.id]);
  const unique = new Set(
    story.rooms.flatMap((code) => {
      const room = roomIndex.get(code.replace(/-/g, ""));
      return room?.fid === f.id ? [room.floor] : [];
    }),
  );
  if (unique.size === 1 && byId.has(f.id))
    return unique.values().next().value ?? "";
  return "";
}
