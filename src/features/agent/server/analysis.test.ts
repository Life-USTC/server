import assert from "node:assert/strict";
import { test } from "node:test";
import {
  itemInterval,
  occurrenceId,
  proposal,
  type Statement,
  verifyProposal,
} from "./analysis";

const item: Statement = {
  title: "校区班车时刻调整",
  kind: "service_change",
  change: "announcement",
  start: "2026-12-24",
  end: "2027-01-12",
  locations: ["西区", "高新校区"],
  audiences: [],
  tags: [],
  imageId: null,
  evidence: "暂停",
  action: null,
  related: null,
  youngId: null,
};
const source = {
  body: "暂停",
  imageIds: [] as string[],
  tools: [] as string[],
  events: new Set<string>(),
  related: new Map<string, string>(),
};
const draft = {
  summary: "公告",
  intent: "change",
  tags: [],
  highlights: ["暂停", "未提及", "暂停"],
  items: [item],
};

test("inclusive Shanghai dates retain precision across a year without guessing a deadline", () => {
  const time = itemInterval(item);
  assert.deepEqual(time, {
    startsAt: new Date("2026-12-23T16:00Z"),
    endsAt: new Date("2027-01-12T16:00Z"),
    startDay: true,
    endDay: true,
  });
  assert.equal(
    itemInterval({
      start: null,
      end: "2027-01-12T17:30",
    }).endsAt?.toISOString(),
    "2027-01-12T09:30:00.000Z",
  );
  for (const end of [
    "2025-02-29",
    "2026-12-23",
    "2026-12-24 25:01",
    "12月24日",
  ])
    assert.throws(() => itemInterval({ ...item, end }));
});
test("occurrences follow exact slots or explicit changes", () => {
  const first = occurrenceId(item, "r", 0);
  assert.equal(
    first,
    occurrenceId({ ...item, locations: item.locations.toReversed() }, "r2", 2),
  );
  assert.notEqual(
    first,
    occurrenceId({ ...item, start: "2026-12-25" }, "r", 0),
  );
  const undated = { ...item, start: null, end: null };
  assert.notEqual(
    occurrenceId(undated, "r", 0),
    occurrenceId(undated, "r2", 0),
  );
  assert.equal(
    first,
    occurrenceId({ ...undated, change: "cancelled", related: first }, "r2", 1),
  );
});
test("a change can only refer to the same type of item from an actual lookup", () => {
  const related = "a";
  const change = {
    ...draft,
    items: [{ ...item, change: "resolved", related }],
  };
  assert.throws(() => verifyProposal(change, source), /relation/);
  const seen = { ...source, related: new Map([[related, "service_change"]]) };
  assert.throws(() => verifyProposal(change, seen), /lookup/);
  assert.deepEqual(
    verifyProposal(change, { ...seen, tools: ["search_items"] }).highlights,
    ["暂停"],
  );
  assert.throws(
    () =>
      verifyProposal(change, {
        ...seen,
        related: new Map([[related, "activity"]]),
        tools: ["search_items"],
      }),
    /relation/,
  );
});
test("keep the first four distinct literal highlights without losing a verified session", () => {
  const youngId = "session";
  const activity = { ...item, kind: "activity", youngId };
  const context = {
    ...source,
    events: new Set([youngId]),
    tools: ["search_activities"],
    body: "暂停 预告 在 🎶 礼堂 免票入场 节目单 演出当天",
  };
  const generated = {
    ...draft,
    items: [activity],
    highlights: [
      "未提及",
      " 预告 ",
      "预告",
      null,
      "",
      "在",
      "🎶",
      "礼堂",
      "免票入场",
      "节目单",
      "演出当天",
    ],
  };
  const result = verifyProposal(generated, context);
  assert.deepEqual(result.highlights, ["预告", "礼堂", "免票入场", "节目单"]);
  assert.equal(result.items[0].youngId, youngId);
  assert.ok(proposal.safeParse(result).success);
  assert.equal(
    proposal.safeParse({
      ...result,
      highlights: [...result.highlights, "演出当天"],
    }).success,
    false,
  );
  assert.throws(
    () => verifyProposal(generated, { ...context, events: new Set() }),
    /unverified event evidence/,
  );
  assert.throws(
    () =>
      verifyProposal(generated, {
        ...context,
        body: "预告 在 礼堂 免票入场 节目单 演出当天",
      }),
    /unverified evidence/,
  );
});
test("poster text requires a submitted image and cannot appear as a body highlight", () => {
  const imageId = "a".repeat(64);
  const input = { ...draft, items: [{ ...item, imageId }] };
  const context = { ...source, body: "" };
  assert.throws(() => verifyProposal(input, context), /evidence/);
  const result = verifyProposal(input, { ...context, imageIds: [imageId] });
  assert.deepEqual(result.highlights, []);
  assert.equal(result.items[0].imageId, imageId);
});

test("recover only an unambiguous literal evidence span across line wrapping", () => {
  const input = { ...draft, items: [{ ...item, evidence: "校园服务暂停" }] };
  assert.equal(
    verifyProposal(input, { ...source, body: "校园服务\n 暂停。" }).items[0]
      .evidence,
    "校园服务\n 暂停",
  );
  for (const body of [
    "校园服务正常运行",
    "校园服务并未暂停",
    "校园服务 暂停，校园服务\n暂停",
  ]) {
    assert.throws(
      () => verifyProposal(input, { ...source, body }),
      /unverified evidence/,
    );
  }
});

test("a long roundup keeps the first twelve items without retrying the article", () => {
  const result = verifyProposal(
    {
      ...draft,
      items: Array.from({ length: 13 }, (_, i) => ({
        ...item,
        title: `安排${i}`,
      })),
    },
    source,
  );
  assert.equal(result.items.length, 12);
  assert.equal(result.items[11].title, "安排11");
  assert.ok(proposal.safeParse(result).success);
});
