import { expect, spyOn, test } from "bun:test";
import {
  getRoomMapForValidatedCode,
  loadRoomMapDirectory,
} from "./room-map-service";

test("warm marked rooms resolve without fetching fallback image rules", async () => {
  const manifestPath = "/room_maps.json";
  const rulesPath = "/building_img_rules.json";
  const requests: string[] = [];
  const fetch = spyOn(globalThis, "fetch").mockImplementation(async (input) => {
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
  });

  try {
    const browse = await loadRoomMapDirectory("");
    const map = await getRoomMapForValidatedCode("3A204");
    const inline = await loadRoomMapDirectory("３Ａ２０４");
    expect(map).toMatchObject({
      code: "3A204",
      building: "三教主",
      floor: "2",
      status: "highlighted",
    });
    expect(inline.initialMap).toEqual(map);
    expect(inline.buildings).toEqual(browse.buildings);
    expect(requests).toEqual([manifestPath]);

    expect(await getRoomMapForValidatedCode("3A205")).toMatchObject({
      code: "3A205",
      status: "overview",
      building: null,
      floor: null,
    });
    expect((await loadRoomMapDirectory("ROOMX")).initialMap?.status).toBe(
      "unavailable",
    );
    expect(requests).toEqual([manifestPath, rulesPath]);
  } finally {
    fetch.mockRestore();
  }
});
