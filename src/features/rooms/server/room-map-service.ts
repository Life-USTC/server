import { logAppEvent } from "@/lib/log/app-logger";
import {
  fetchLifeUstcStaticJson,
  getLifeUstcStaticUrl,
} from "@/lib/static-assets";
import {
  loadBuildingImgRules,
  lookupBuildingImagePath,
} from "@/shared/lib/location/static-building-images";
import {
  type RoomMap,
  type RoomMapManifest,
  roomMapManifestSchema,
} from "./room-map-schema";

type ManifestRoom = RoomMapManifest["rooms"][number];
let cached: { rooms: Map<string, ManifestRoom>; expires: number } | undefined;

function freshRooms() {
  return cached && cached.expires > Date.now() ? cached.rooms : undefined;
}

async function loadRooms() {
  const rooms = freshRooms();
  if (rooms) return rooms;
  const raw = await fetchLifeUstcStaticJson<unknown>("room_maps.json", null);
  const parsed = roomMapManifestSchema.safeParse(raw);
  const index = new Map<string, ManifestRoom>();
  if (!parsed.success) {
    if (raw !== null)
      logAppEvent("warn", "Invalid room map manifest", {
        source: "life-ustc-static",
        pathname: "room_maps.json",
      });
    return index;
  }
  for (const room of parsed.data.rooms) {
    if (!index.has(room.code)) index.set(room.code, room);
  }
  cached = { rooms: index, expires: Date.now() + 300_000 };
  return index;
}

function highlightedRoom({
  code,
  building,
  floor,
  imagePath,
  sourceImagePath,
}: ManifestRoom): RoomMap {
  return {
    code,
    building,
    floor,
    status: "highlighted",
    imageUrl: getLifeUstcStaticUrl(imagePath),
    sourceImageUrl: getLifeUstcStaticUrl(sourceImagePath),
  };
}

/** Only for adapter output already validated by roomCodeSchema.
 * Its normalized result may legitimately be longer than the raw-input limit. */
export async function getRoomMapForValidatedCode(
  code: string,
): Promise<RoomMap> {
  // A cached marked image takes precedence. Otherwise keep both reads parallel.
  const cachedRoom = freshRooms()?.get(code);
  if (cachedRoom) return highlightedRoom(cachedRoom);
  const [rooms, rules] = await Promise.all([
    loadRooms(),
    loadBuildingImgRules(),
  ]);
  const room = rooms.get(code);
  if (room) return highlightedRoom(room);

  const imageUrl = lookupBuildingImagePath(rules, code);
  return {
    code,
    building: null,
    floor: null,
    status: imageUrl ? "overview" : "unavailable",
    imageUrl,
    sourceImageUrl: imageUrl,
  };
}
