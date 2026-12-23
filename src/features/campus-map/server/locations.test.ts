import assert from "node:assert/strict";
import { test } from "node:test";
import { publicationTerms, roomChoice } from "../engine/room-code.js";
import { destination, eventDestinations, locate } from "./locations";
import { publicationLocations } from "./publication-locations";

test("campus addresses resolve to the same place as reviewed organization keys", () => {
  assert.deepEqual(locate("西区图书馆403室"), [destination("west.library")]);
  assert.deepEqual(
    locate("西区活动中心二楼大礼堂")[0]?.href,
    "/campus/map?place=west.activity",
  );
  assert.deepEqual(locate("学生活动中心 报告厅 2026"), []);
  assert.deepEqual(destination("not-in-the-map"), null);
});
test("room links follow the actual traced floors", () => {
  assert.deepEqual(
    locate("第一场在３Ａ１０３，第二场在 G2B503").map((x) => x.room),
    ["3A103", "G2-B503"],
  );
});

test("index and details retain both event addresses and deduplicate rooms", () => {
  const { links } = eventDestinations("西区图书馆", [
    { placeInfo: "3A103" },
    { placeInfo: "３Ａ１０３" },
    null,
    {},
  ]);
  assert.deepEqual(
    links.map((v) => v.href),
    ["/campus/map?place=west.library", "/campus/map?room=3A103"],
  );
});

test("place links use the corrected venue directory", () => {
  for (const [label, key] of [
    ["青年之家（中区）", "middle.youth-house"],
    ["中区青年之家会议室", "middle.youth-house"],
    ["东区档案馆（214 楼）", "east.archives"],
    ["东校区档案馆", "east.archives"],
    ["东区校医院", "east.hospital"],
  ]) {
    const target = destination(key);
    assert.equal(target?.href, `/campus/map?place=${key}`);
    assert.deepEqual(locate(label, true), [target]);
  }
});

test("qualified classroom aliases follow the same inventory as map search", () => {
  for (const [label, code] of [
    ["西区三教A103", "3A103"],
    ["东区5101教室", "5101"],
    ["东区第二教学楼2102教室", "2102"],
    ["东区第二教学楼（2102教室）", "2102"],
  ]) {
    assert.equal(locate(label, true)[0]?.href, `/campus/map?room=${code}`);
    assert.equal(roomChoice(label, undefined).code, code);
  }
  for (const label of [
    "B101",
    "高新图教101室",
    "西区5101教室",
    "东区三教A103",
    "东区—3A103",
    "东区：3A103",
    "东区三教：3A103",
  ]) {
    assert.equal(
      locate(label, true).some((target) => target.room),
      false,
      label,
    );
  }
  assert.deepEqual(locate("活动报道 5101"), []);
  assert.deepEqual(locate("5101"), []);
  assert.deepEqual(locate("西区第二教学楼2102教室", true), []);
  assert.deepEqual(locate("活动地点在东区三教3A103"), []);
  assert.deepEqual(
    locate("3A（201）", true).map((target) => target.room),
    ["3A201"],
  );
  assert.deepEqual(
    locate("GT-A（401）", true).map((target) => target.room),
    ["GT-A401"],
  );
});

test("an unrecognized free-text venue keeps its own label", () => {
  const { entries } = eventDestinations("线上", [{ placeInfo: "3A103" }]);
  assert.deepEqual(entries[0], { label: "线上", links: [] });
  assert.equal(entries[1]?.label, "3A103");
  assert.equal(entries[1]?.links[0]?.href, "/campus/map?room=3A103");
});

test("event destination room lists ignore parenthetical notes", () => {
  for (const label of [
    "西区三教3A103（从南门进）",
    "3A103 和 3A105",
    "3A103（限30人）",
  ]) {
    const { links } = eventDestinations(label, []);
    assert.deepEqual(
      links.map((link) => link.room),
      label === "3A103 和 3A105" ? ["3A103", "3A105"] : ["3A103"],
      label,
    );
  }
  assert.deepEqual(locate("东区三教3A103", true), []);
});

test("publication location resolver reads Markdown-only news bodies", () => {
  assert.deepEqual(
    publicationLocations({
      title: "活动安排",
      summary: null,
      bodyText: null,
      bodyMarkdown:
        "活动地点：[东区第二教学楼2102教室](https://example.test)。",
    }).map((link) => link.href),
    ["/campus/map?room=2102"],
  );
  assert.deepEqual(
    publicationLocations({
      title: "活动安排",
      summary: null,
      bodyText: "",
      bodyMarkdown: "请到东区第二教学楼2102教室集合。",
    }).map((link) => link.href),
    ["/campus/map?room=2102"],
  );
});

test("only a room's own heading qualifies its campus", () => {
  assert.deepEqual(
    locate("在东区参加活动并前往3A103").map((x) => x.room),
    ["3A103"],
  );
  assert.deepEqual(
    locate("活动地点西区三教3A（201）").map((x) => x.room),
    ["3A201"],
  );
  assert.deepEqual(
    locate("3A103（限2102人）", true).map((x) => x.room),
    ["3A103"],
  );
});

test("qualified search and inline locations use the same separators", () => {
  for (const separator of ["：", "·", "/", "—", " ／ "]) {
    const west = "西区三教" + separator + "A103";
    const east = "东区" + separator + "3A103";
    assert.ok(publicationTerms(west).includes("3A103"));
    assert.deepEqual(
      locate(west, true).map((x) => x.room),
      ["3A103"],
    );
    assert.deepEqual(locate(east, true), []);
    assert.deepEqual(locate("活动地点在" + east), []);
  }
  assert.deepEqual(
    locate("3A103/3A105", true).map((x) => x.room),
    ["3A103", "3A105"],
  );
});
