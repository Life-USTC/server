import { roomCodeFromLocation } from "@/features/rooms/lib/room-code";
import type {
  RoomMapBuilding,
  RoomMapFloor,
} from "@/features/rooms/lib/room-map-types";
import { logAppEvent } from "@/lib/log/app-logger";
import {
  fetchLifeUstcStaticJson,
  getLifeUstcStaticUrl,
} from "@/lib/static-assets";
import {
  loadBuildingImgRules,
  lookupBuildingImagePath,
} from "@/shared/lib/location/static-building-images";
import type { BuildingImgRule } from "@/shared/lib/location/static-location-types";
import {
  type RoomMap,
  type RoomMapManifest,
  roomCodeSchema,
  roomMapManifestSchema,
} from "./room-map-schema";

export interface RoomMapAssets {
  manifest: RoomMapManifest;
  rules: BuildingImgRule[];
}
let cached: { manifest: RoomMapManifest; expires: number } | undefined;

function freshRoomMapManifest(): RoomMapManifest | undefined {
  return cached && cached.expires > Date.now() ? cached.manifest : undefined;
}

async function loadRoomMapManifest(): Promise<RoomMapManifest> {
  const manifest = freshRoomMapManifest();
  if (manifest) return manifest;
  const raw = await fetchLifeUstcStaticJson<unknown>("room_maps.json", null);
  const parsed = roomMapManifestSchema.safeParse(raw);
  if (!parsed.success) {
    if (raw !== null)
      logAppEvent("warn", "Invalid room map manifest", {
        source: "life-ustc-static",
        pathname: "room_maps.json",
      });
    return { rooms: [] };
  }
  cached = { manifest: parsed.data, expires: Date.now() + 300_000 };
  return parsed.data;
}

export async function loadRoomMapAssets(): Promise<RoomMapAssets> {
  const [manifest, rules] = await Promise.all([
    loadRoomMapManifest(),
    loadBuildingImgRules(),
  ]);
  return { manifest, rules };
}

export function lookupRoomMap(
  location: string | null | undefined,
  assets: RoomMapAssets,
): RoomMap | null {
  const code = roomCodeFromLocation(location);
  return code ? lookupCanonicalRoomMap(code, assets) : null;
}

type ManifestRoom = RoomMapManifest["rooms"][number];
const roomsByManifest = new WeakMap<
  RoomMapManifest,
  Map<string, ManifestRoom>
>();

function roomsByCode(manifest: RoomMapManifest) {
  let index = roomsByManifest.get(manifest);
  if (!index) {
    index = new Map();
    for (const room of manifest.rooms) {
      if (!index.has(room.code)) index.set(room.code, room);
    }
    roomsByManifest.set(manifest, index);
  }
  return index;
}

async function loadRoomMapLookupAssets(code: string): Promise<RoomMapAssets> {
  const manifest = freshRoomMapManifest();
  // The marked image is already known. Keep both reads parallel when it isn't.
  if (manifest && roomsByCode(manifest).has(code))
    return { manifest, rules: [] };
  return loadRoomMapAssets();
}

function lookupCanonicalRoomMap(code: string, assets: RoomMapAssets): RoomMap {
  const room = roomsByCode(assets.manifest).get(code);
  if (room)
    return {
      code,
      building: room.building,
      floor: room.floor,
      status: "highlighted",
      imageUrl: getLifeUstcStaticUrl(room.imagePath),
      sourceImageUrl: getLifeUstcStaticUrl(room.sourceImagePath),
    };
  const imageUrl = lookupBuildingImagePath(assets.rules, code);
  return {
    code,
    building: null,
    floor: null,
    status: imageUrl ? "overview" : "unavailable",
    imageUrl,
    sourceImageUrl: imageUrl,
  };
}

const compareFloors = (left: RoomMapFloor, right: RoomMapFloor) =>
  Number(left.floor) - Number(right.floor) ||
  left.floor.localeCompare(right.floor);

/** Resolve the result and floor directory from the same manifest. */
export async function loadRoomMapDirectory(rawRoom: string) {
  const room = roomCodeSchema.safeParse(rawRoom);
  const assets = room.success
    ? await loadRoomMapLookupAssets(room.data)
    : { manifest: await loadRoomMapManifest(), rules: [] };

  return {
    buildings: listRoomMapBuildings(assets.manifest),
    initialMap: room.success ? lookupCanonicalRoomMap(room.data, assets) : null,
  };
}

function listRoomMapBuildings(manifest: RoomMapManifest): RoomMapBuilding[] {
  const buildings = new Map<string, Map<string, string[]>>();
  for (const room of roomsByCode(manifest).values()) {
    const floors = buildings.get(room.building) ?? new Map<string, string[]>();
    buildings.set(room.building, floors);
    const codes = floors.get(room.floor);
    if (codes) codes.push(room.code);
    else floors.set(room.floor, [room.code]);
  }

  return [...buildings]
    .map(([building, floors]) => ({
      building,
      floors: [...floors]
        .map(([floor, codes]) => ({
          floor,
          codes: codes.sort((left, right) => left.localeCompare(right)),
        }))
        .sort(compareFloors),
      roomCount: [...floors.values()].reduce(
        (total, codes) => total + codes.length,
        0,
      ),
    }))
    .sort(
      (left, right) =>
        right.roomCount - left.roomCount ||
        left.building.localeCompare(right.building),
    );
}

/** Only for adapter output already validated by roomCodeSchema.
 * Its normalized result may legitimately be longer than the raw-input limit. */
export async function getRoomMapForValidatedCode(
  code: string,
): Promise<RoomMap> {
  return lookupCanonicalRoomMap(code, await loadRoomMapLookupAssets(code));
}
