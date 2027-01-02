import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import { itemInterval } from "./analysis";
import {
  couldShareEvent,
  type EventChoice,
  eventChoices,
} from "./event-ambiguity";

const base = {
  ...itemInterval({
    start: "2027-02-18T16:00+08:00",
    end: "2027-02-18T17:00+08:00",
  }),
  title: "低温光谱数据分析培训",
  locations: ["东校区物理楼报告厅"],
};
const item = {
  title: base.title,
  evidence: `16:00–17:00 在${base.locations[0]}举行。`,
  locations: base.locations,
};
const article = { title: base.title, body: item.evidence };

function choice(overrides: Partial<EventChoice> = {}): EventChoice {
  return { ...base, ...overrides };
}

test("use grounded places and topics to separate substantially overlapping sessions", () => {
  const different = choice({
    title: "海外研修申请和招生经验交流",
    locations: ["海棠报告厅"],
    ...itemInterval({
      start: "2027-02-18T15:55+08:00",
      end: "2027-02-18T18:00+08:00",
    }),
  });
  assert.equal(couldShareEvent(base, item, article, different), false);
  assert.equal(
    couldShareEvent(
      base,
      { ...item, locations: ["原文没有的教学楼"] },
      article,
      different,
    ),
    true,
  );
});

test("respect the item quote when one publication describes several different activities", () => {
  const details = {
    title: "校园开源软件交流会",
    evidence: "校园开源软件交流会定于2027年2月18日举行。",
    locations: [],
  };
  const source = {
    title: "校园开源软件交流会和低温光谱数据分析培训安排",
    body: details.evidence + item.evidence,
  };
  const day = itemInterval({ start: "2027-02-18", end: "2027-02-18" });
  assert.equal(couldShareEvent(day, details, source, base), false);
  assert.equal(
    couldShareEvent(
      day,
      { ...details, title: "无出处的编程活动" },
      source,
      base,
    ),
    true,
  );
});

test("keep genuine ambiguity for a matching topic or exact clock and shared venue", () => {
  assert.equal(
    couldShareEvent(base, item, article, choice({ locations: ["海棠报告厅"] })),
    true,
  );
  assert.equal(
    couldShareEvent(
      base,
      item,
      article,
      choice({
        title: "海外访学报名咨询",
        locations: ["东区物理楼报告厅"],
      }),
    ),
    true,
  );
  assert.equal(
    couldShareEvent(base, item, article, choice({ startsAt: null })),
    true,
  );
  assert.equal(couldShareEvent(base, item, article, null), true);
});

test("honor explicitly different campuses for otherwise similar venue names", () => {
  assert.equal(
    couldShareEvent(
      base,
      item,
      article,
      choice({
        title: "遥感影像地质灾害预警",
        locations: ["西校区物理楼报告厅"],
      }),
    ),
    false,
  );
});

test("exclusive Shanghai date bounds and explicit non-overlapping clock windows can rule older sessions out", () => {
  const exactLater = choice(
    itemInterval({ start: "2027-02-18T19:00+08:00", end: null }),
  );
  assert.equal(couldShareEvent(base, item, article, exactLater), false);
  const inclusive = itemInterval({ start: "2027-02-18", end: "2027-02-19" });
  const endDaySession = choice(
    itemInterval({ start: "2027-02-19T23:30+08:00", end: null }),
  );
  const nextDaySession = choice(
    itemInterval({ start: "2027-02-20T00:00+08:00", end: null }),
  );
  assert.equal(couldShareEvent(inclusive, item, article, endDaySession), true);
  assert.equal(
    couldShareEvent(inclusive, item, article, nextDaySession),
    false,
  );
});

test("hydrate actual choices from both sources, disregard withdrawn official rows, and retain unresolved references", async () => {
  const queries: Prisma.Sql[] = [];
  let requestedOfficial: unknown;
  const db = {
    youngEvent: {
      async findMany(args: unknown) {
        requestedOfficial = args;
        return [
          {
            youngId: "young-a",
            name: base.title,
            startAt: base.startsAt,
            endAt: base.endsAt,
            location: base.locations[0],
            sourceMissing: false,
          },
          { youngId: "withdrawn", sourceMissing: true },
        ];
      },
    },
    async $queryRaw(query: Prisma.Sql) {
      queries.push(query);
      return [{ occurrence: "native-a", ...choice() }];
    },
  } as unknown as Prisma.TransactionClient;
  const result = await eventChoices(db, [
    "young-a",
    "notice-native-a",
    "withdrawn",
    "unknown-young",
    "notice-unknown",
    "young-a",
  ]);
  assert.deepEqual(result, [
    base,
    null,
    { occurrence: "native-a", ...base },
    null,
  ]);
  assert.deepEqual((requestedOfficial as { where: unknown }).where, {
    youngId: { in: ["young-a", "withdrawn", "unknown-young"] },
  });
  assert.ok(
    queries[0].values.some((v) => Array.isArray(v) && v.includes("native-a")),
  );
  assert.match(queries[0].sql, /ci\."position"|ci.position/u);
});

test("a concert in a roundup headline does not hide a concurrent exhibition on another campus", () => {
  const title = "校园书画大赛展览";
  const evidence = "展期12月16日至1月20日，东区新图书馆二楼大厅";
  assert.equal(
    couldShareEvent(
      itemInterval({ start: "2026-12-16", end: "2027-01-20" }),
      { title, evidence, locations: ["东区新图书馆二楼大厅"] },
      { title: "校学生合唱团新年音乐会等活动", body: `${title}\n${evidence}` },
      choice({
        title: "校学生合唱团新年音乐会",
        locations: ["西区活动中心二楼大礼堂"],
        ...itemInterval({ start: "2027-01-01T19:00", end: "2027-01-01T21:00" }),
      }),
    ),
    false,
  );
});
