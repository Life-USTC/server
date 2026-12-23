import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getRoomMapForValidatedCode,
  loadRoomMapDirectory,
} from "./room-map-service";

test("warm marked rooms resolve without fetching fallback image rules", async (context) => {
  const manifestPath = "/room_maps.json";
  const rulesPath = "/building_img_rules.json";
  const requests: string[] = [];
  context.mock.method(
    globalThis,
    "fetch",
    async (input: URL | Request | string) => {
      const pathname = new URL(String(input)).pathname;
      requests.push(pathname);
      if (pathname === manifestPath)
        return Response.json({
          rooms: [
            {
              code: "3A204",
              building: "三教主",
              floor: "2",
              imagePath: "imgs/rooms/3A204.png",
              sourceImagePath: "imgs/3A-floor.png",
            },
          ],
        });
      if (pathname === rulesPath)
        return Response.json([
          { regex: "3A2[0-9]{2}", path: "./imgs/3A-floor.png" },
        ]);
      throw new Error(`Unexpected static asset: ${pathname}`);
    },
  );

  const browse = await loadRoomMapDirectory("");
  const map = await getRoomMapForValidatedCode("3A204");
  const inline = await loadRoomMapDirectory("３Ａ２０４");
  assert.partialDeepStrictEqual(map, {
    code: "3A204",
    building: "三教主",
    floor: "2",
    status: "highlighted",
  });
  assert.deepEqual(inline.initialMap, map);
  assert.deepEqual(inline.buildings, browse.buildings);
  assert.deepEqual(requests, [manifestPath]);

  assert.partialDeepStrictEqual(await getRoomMapForValidatedCode("3A205"), {
    code: "3A205",
    status: "overview",
    building: null,
    floor: null,
  });
  assert.equal(
    (await loadRoomMapDirectory("ROOMX")).initialMap?.status,
    "unavailable",
  );
  assert.deepEqual(requests, [manifestPath, rulesPath]);
});
