import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import {
  type ActivitySource,
  coalesceStandaloneActivities,
  coalesceVerifiedOccurrences,
  type ExistingActivitySource,
  sameStandaloneActivity,
} from "./activity-dedup";

const topic = "低温条件下钙钛矿电荷传输特性的实验观测与分析";
const venue = "理化中心第三报告厅";
const start = new Date("2027-02-18T08:00:00.000Z");
const end = new Date("2027-02-18T09:00:00.000Z");
function sample(
  id: string,
  data: Partial<ActivitySource["item"]> = {},
  body?: string,
  imported = 1,
): ExistingActivitySource {
  const title = data.title ?? topic;
  return {
    publicationId: `publication-${id}`,
    approvedAt: new Date(1_000 * imported),
    article: { title, body: body ?? title },
    item: {
      revisionId: `revision-${id}`,
      position: 0,
      occurrence: id,
      title,
      kind: "activity",
      change: "announcement",
      startsAt: start,
      endsAt: end,
      startDay: false,
      endDay: false,
      locations: [venue],
      audiences: [],
      evidence: title,
      ...data,
    },
  };
}

test("merge title framing with exact time and a shared verified venue while preserving each source", () => {
  const notice = sample(
    "notice",
    { title: `研究交流 | ${topic}` },
    undefined,
    1,
  );
  const poster = sample(
    "poster",
    { imageId: "a".repeat(64), locations: [venue, "线上会议另外直播"] },
    undefined,
    2,
  );
  assert.ok(sameStandaloneActivity(notice, poster));
  for (const [incoming, earlier] of [
    [notice, poster],
    [poster, notice],
  ]) {
    const [combined] = coalesceVerifiedOccurrences(
      [incoming.item],
      incoming.article,
      [incoming, earlier],
      new Set(),
    );
    assert.deepEqual(combined, {
      ...incoming.item,
      occurrence: notice.item.occurrence,
    });
  }
});

test("do not use a shared clock or similar titles to merge activities with no independently named venue", () => {
  const a = sample("a", { locations: [] });
  const b = sample("b", { locations: [] });
  assert.equal(sameStandaloneActivity(a, b), false);
  assert.equal(
    sameStandaloneActivity(
      sample("old"),
      sample("new", { title: "低温条件下钙钛矿电荷捕获的理论模型与数值模拟" }),
    ),
    false,
  );
  assert.equal(
    sameStandaloneActivity(
      sample("old", { title: `不同角色甲 | ${topic}` }),
      sample("new", { title: `不同角色乙 | ${topic}` }),
    ),
    false,
  );
});

test("honor conflicting positively stated people, audiences, venues and schedules", () => {
  const a = sample("a", {}, `${topic}\n报告人：林畅\n地点：${venue}`);
  const b = sample("b", {}, `${topic}\n报告人：邓颖\n地点：${venue}`);
  const c = sample("c", {}, `${topic}\n讲者：邓颖\n会场：${venue}`);
  const d = sample("d", {}, `${topic}\n讲者：林畅\n会场：${venue}`);
  assert.equal(sameStandaloneActivity(a, b), false);
  assert.equal(sameStandaloneActivity(a, c), false);
  assert.ok(sameStandaloneActivity(a, d));
  assert.equal(
    sameStandaloneActivity(
      sample("one", {}, `${topic}\n林畅将用自己的近期研究作现场分享。`),
      sample("two", {}, `${topic}\n邓颖将用自己的近期研究作现场分享。`),
    ),
    false,
  );
  for (const fields of [
    { locations: ["理化中心第四报告厅"] },
    { audiences: ["培训班学员"] },
    { endsAt: new Date("2027-02-18T08:40:00.000Z") },
    { startsAt: new Date("2027-02-18T08:00:20.000Z") },
    { startDay: true },
    { youngId: "official-young" },
    { change: "update" },
  ]) {
    assert.equal(sameStandaloneActivity(a, sample("other", fields)), false);
  }
});

test("keep ambiguity when an incoming statement has two mutually inconsistent possible occurrences", () => {
  const a = sample("a", { locations: [venue, "演示分场甲室"] });
  const b = sample("b", { locations: [venue, "演示分场乙室"] });
  const c = sample("incoming");
  assert.ok(sameStandaloneActivity(a, c));
  assert.ok(sameStandaloneActivity(b, c));
  assert.equal(sameStandaloneActivity(a, b), false);
  assert.deepEqual(
    coalesceVerifiedOccurrences([c.item], c.article, [a, b], new Set()),
    [c.item],
  );
});

test("reuse the occurrence with more public sources and leave explicit relationships alone", () => {
  const first = sample("early", {}, undefined, 1);
  const current = sample("common", {}, undefined, 2);
  const another = { ...current, publicationId: "independent-copy" };
  const incoming = sample("incoming");
  assert.equal(
    coalesceVerifiedOccurrences(
      [incoming.item],
      incoming.article,
      [first, current, another],
      new Set(),
    )[0].occurrence,
    current.item.occurrence,
  );
  assert.deepEqual(
    coalesceVerifiedOccurrences(
      [incoming.item],
      incoming.article,
      [first, current, another],
      new Set([0]),
    ),
    [incoming.item],
  );
});

test("adapter is scoped to verified slots and stops on an incomplete candidate window", async () => {
  const a = sample("published"),
    b = sample("incoming");
  const sql: Prisma.Sql[] = [];
  let overflow = false;
  const tx = {
    async $queryRaw(query: Prisma.Sql) {
      sql.push(query);
      if (query.sql.includes("pg_advisory_xact_lock")) return [];
      return [
        {
          ...a.item,
          publicationId: a.publicationId,
          approvedAt: a.approvedAt,
          articleTitle: a.article.title,
          articleBody: a.article.body,
          overflow,
        },
      ];
    },
  } as unknown as Prisma.TransactionClient;
  assert.deepEqual(
    await coalesceStandaloneActivities(tx, [b.item], b.article, new Set([0])),
    [b.item],
  );
  assert.equal(sql.length, 0);
  const [result] = await coalesceStandaloneActivities(
    tx,
    [b.item],
    b.article,
    new Set(),
  );
  assert.equal(result.occurrence, a.item.occurrence);
  assert.equal(sql.length, 2);
  assert.match(sql[0].sql, /pg_advisory_xact_lock/u);
  assert.match(sql[1].sql, /tail.change='announcement'/u);
  overflow = true;
  assert.deepEqual(
    await coalesceStandaloneActivities(tx, [b.item], b.article, new Set()),
    [b.item],
  );
});
