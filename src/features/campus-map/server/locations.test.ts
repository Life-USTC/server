import assert from "node:assert/strict";
import { test } from "node:test";
import catalog from "../data/search.json";
import { clean, publicationTerms, roomChoice } from "../engine/room-code.js";
import {
  destination,
  eventDestinations,
  locate,
  locationTerms,
} from "./locations";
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

test("catalog codes and common imported addresses survive search and reverse lookup", () => {
  for (const [address, code] of [
    ...catalog.buildings.flatMap((b) => b.codes.map((code) => [code, code])),
    ["G2RB503", "G2-B503"],
    ["高新校区学科2号楼B-503", "G2-B503"],
    ["高新校区图教中心C区103", "GT-C103"],
    ["太湖路校区A101教室", "TH-A101"],
    ["东2409", "2409"],
    ["教2307", "2307"],
    ["东区第五教学5101", "5101"],
    ["A103", "3A103"],
  ]) {
    assert.equal(roomChoice(address, undefined).code, code, address);
    const link = eventDestinations(address, []).links.find(
      (x) => x.room === code,
    );
    assert.ok(link, address);
    assert.ok(
      locationTerms(link.id).some((t) => clean(address).includes(clean(t))),
      address,
    );
    assert.ok(publicationTerms(address).includes(clean(code)), address);
  }
});

test("building names constrain short codes and preserve punctuation inside names", () => {
  for (const address of [
    "物质科研楼A404",
    "高新校区1号学科楼A113教工之家",
    "高新1号学科楼A216会议室",
    "高新校区学科2号楼A-213",
    "GT-A404",
  ]) {
    assert.ok(!locate(address, true).some((x) => x.room), address);
  }
  for (const [label, key] of [
    ["西区第三教学楼 A、B 楼", "west.teaching-3-ab"],
    ["东区服务楼", "w271365637"],
    ["东区一教", "east.teaching-1"],
    ["西区大礼堂", "west.activity"],
  ]) {
    assert.deepEqual(locate(label, true), [destination(key)], label);
  }
  assert.equal(locate("高新区图教中心C101多功能厅举行。")[0]?.room, "GT-C101");
  assert.equal(locate("西校区第三教学楼3B103多功能教室")[0]?.room, "3B103");
});

test("published activity aliases resolve to buildings without inventing rooms", () => {
  for (const [label, id] of [
    ["物质科研楼A404", "w686068242"],
    ["学科二号楼A419A", "w1435377494"],
    ["高新校区学科2号楼B-101", "w1435377495"],
    ["高新1号学科楼A216", "w1435377507"],
    ["东活四楼有氧健身房", "w267624861"],
    ["力5楼901", "w259865848"],
    ["西图研讨室 214", "w259873139"],
  ]) {
    assert.deepEqual(locate(label, true), [destination(id)], label);
    assert.ok(
      locationTerms(id).some((t) => clean(label).includes(clean(t))),
      label,
    );
  }
  assert.deepEqual(locate("华东活动与东西图景"), []);
  assert.deepEqual(locate("东区物质科研楼三楼报告厅", true), []);
  assert.equal(locate("中校区艺术中心三楼303", true)[0]?.room, "ARTS303");
});
