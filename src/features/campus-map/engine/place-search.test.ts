import assert from "node:assert/strict";
import { test } from "node:test";
import directory from "../data/directory.json";
import { englishName, englishPlace } from "./names";
import { createPlaceSearch, mapRoomChoice } from "./place-search";
import { clean, roomChoice } from "./room-code";

const places = Object.entries(directory).map(([id, detail]) => ({
  id,
  ...detail,
}));
const matchPlaces = createPlaceSearch(places);
const keys = (query: string) =>
  matchPlaces(clean(query), "", false, false).places.map(({ key }) => key);

test("campus and teaching building names are searchable in English and Chinese", () => {
  assert.deepEqual(keys("First Teaching Building"), ["east.teaching-1"]);
  assert.deepEqual(keys("东区第一教学楼"), ["east.teaching-1"]);
  assert.deepEqual(keys("East Campus Library"), ["east.library"]);
  assert.deepEqual(keys("East Library"), ["east.library"]);
  assert.deepEqual(keys("West Campus Third Teaching Building A and B"), [
    "west.teaching-3-ab",
  ]);
  assert.ok(keys("East Campus").includes("east.teaching-1"));
  assert.ok(!keys("East Campus").includes("west.teaching-3-ab"));
  assert.equal(englishName("红专并进 理实交融"), "红专并进 理实交融");
  assert.equal(
    englishPlace(directory.n10582890764),
    "University Motto Inscription",
  );
  assert.equal(
    englishName("校外 · 金寨路91号立基大厦一层"),
    "Off campus · 1F, Liji Building, 91 Jinzhai Rd",
  );
  assert.equal(englishName("校外 · 新地址"), "Off campus · 新地址");
});

test("English map room qualifiers use the canonical classroom inventory", () => {
  assert.equal(mapRoomChoice("First Teaching Building Room 1101").code, "1101");
  assert.equal(
    mapRoomChoice("West Campus Third Teaching Building 3A103").code,
    "3A103",
  );
  assert.equal(
    mapRoomChoice("East Campus Third Teaching Building 3A103").code,
    null,
  );
  assert.equal(mapRoomChoice("一教1101").code, "1101");
  assert.equal(
    mapRoomChoice("East Campus New Mathematics Building Room MS308").code,
    "MS308",
  );
  assert.equal(mapRoomChoice("New Mathematics Building MS308").code, "MS308");
  assert.equal(
    mapRoomChoice("West Campus New Mathematics Building MS308").code,
    null,
  );
  assert.equal(mapRoomChoice("Teaching Building 3 3C101").code, "3C101");
  assert.equal(mapRoomChoice("Third Teaching Building C 3A103").code, null);
  assert.equal(
    mapRoomChoice("Gaoxin Library and Education Center B GT-B109").code,
    "GT-B109",
  );
  assert.equal(roomChoice("First Teaching Building Room 1101").code, null);
});
