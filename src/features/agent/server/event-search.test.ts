import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import { searchActivities } from "./event-search";

type VectorMatch = { id: string; score: number };
function withVectors<T>(matches: VectorMatch[], search: () => Promise<T>) {
  return runWithCloudflareRuntimeEnv(
    {
      AI: { run: async () => ({ data: [Array(1024).fill(0.03)] }) },
      AGENT_VECTORS: {
        async query(_: number[], options: { namespace?: string }) {
          assert.ok(
            options.namespace === "event" || options.namespace === "activity",
          );
          return { matches: options.namespace === "event" ? matches : [] };
        },
        async upsert() {
          return { mutationId: "event-test-mutation" };
        },
      },
    },
    search,
  );
}

function event(youngId: string, lexical: number, exactTime = false) {
  return {
    activityId: youngId,
    youngId,
    occurrence: null,
    name: youngId,
    startAt: new Date("2026-08-15T04:30:00Z"),
    endAt: null,
    applyEndAt: null,
    location: null,
    organizer: null,
    active: true,
    category: null,
    change: null,
    startDay: false,
    endDay: false,
    eligible: true,
    exactTime,
    lexical,
  };
}

type Fixture = Omit<
  ReturnType<typeof event>,
  "youngId" | "occurrence" | "change" | "startAt" | "endAt"
> & {
  youngId: string | null;
  occurrence: string | null;
  change: string | null;
  startAt: Date | null;
  endAt: Date | null;
};

function database(...results: Fixture[][]) {
  const calls: Prisma.Sql[] = [];
  const db = {
    $queryRaw(query: Prisma.Sql) {
      calls.push(query);
      assert.ok(results.length > 0, "unexpected event lookup");
      return Promise.resolve(results.shift());
    },
  } as unknown as Prisma.TransactionClient;
  return { db, calls };
}

test("merge keyword and current semantic events while keeping exact titles first", async () => {
  const literal = [event("exact", 4), event("keyword", 2), event("same", 2)];
  const hydrated = [
    event("semantic", 0),
    event("same", 2),
    event("low-relevance", 0),
  ];
  const { db, calls } = database(literal, hydrated);
  const results = await withVectors(
    [
      { id: "semantic", score: 0.89 },
      { id: "same", score: 0.83 },
      { id: "low-relevance", score: 0.62 },
      { id: "stale", score: 0.99 },
    ],
    () => searchActivities(db, { keyword: "光学实验室讲习" }),
  );
  assert.deepEqual(
    results.map(({ youngId }) => youngId),
    ["exact", "same", "keyword", "semantic"],
  );
  assert.equal(calls.length, 2);
  assert.ok(calls[0].values.includes("光学实验室讲习"));
  assert.ok(calls[0].values.includes("光学"));
  assert.ok(
    calls[1].values.some(
      (value) => Array.isArray(value) && value.includes("stale"),
    ),
  );
});

test("bound keywords and vector IDs by Shanghai start date and prioritize the requested minute", async () => {
  const { db, calls } = database(
    [event("same-name-earlier", 4)],
    [event("requested-session", 2, true)],
  );
  const results = await withVectors(
    [{ id: "requested-session", score: 0.72 }],
    () =>
      searchActivities(db, {
        keyword: "Report",
        date: "2026-08-15",
        time: "12:30",
      }),
  );
  assert.deepEqual(
    results.map(({ youngId }) => youngId),
    ["requested-session", "same-name-earlier"],
  );
  assert.equal(results[0].startAt, "2026-08-15T12:30:00+08:00");
  for (const query of calls) {
    assert.ok(query.values.includes("2026-08-14T16:00:00.000Z"));
    assert.ok(query.values.includes("2026-08-15T16:00:00.000Z"));
    assert.ok(query.values.includes("2026-08-15T04:30:00.000Z"));
  }
});

test("keyword and date-only searches work without vector bindings", async () => {
  const rows = Array.from({ length: 12 }, (_, i) => event(`event-${i}`, 2));
  for (const args of [{ keyword: "Film Club" }, { date: "2026-08-15" }]) {
    const { db, calls } = database(rows);
    const result = await searchActivities(db, args);
    assert.equal(result.length, 7);
    assert.equal(calls.length, 1);
  }
});

test("skip SQL for empty filters and reject an invalid explicit date", async () => {
  const { db, calls } = database();
  assert.deepEqual(await searchActivities(db, {}), []);
  await assert.rejects(
    searchActivities(db, { date: "2026-02-30" }),
    RangeError,
  );
  assert.equal(calls.length, 0);
});

test("exclude only the source revision from standalone evidence", async () => {
  const { db, calls } = database([event("official", 3)]);
  const rows = await searchActivities(db, {
    keyword: "分析当前文章",
    excludeRevisionId: "self",
  });
  assert.equal(rows[0].youngId, "official");
  const [officialSql, extractedSql] = calls[0].sql.split("UNION ALL");
  assert.doesNotMatch(officialSql, /"revisionId"/u);
  assert.match(extractedSql, /ci\."revisionId"<>/u);
  assert.ok(calls[0].values.includes("self"));
});

test("excluding a close neighbor by date must not promote distant sessions", async () => {
  const literal = event("literal", 2);
  const { db } = database(
    [literal],
    [
      literal,
      event("tail", 0),
      { ...event("different-day", 4), eligible: false },
    ],
  );
  const results = await withVectors(
    [
      { id: "different-day", score: 0.92 },
      { id: "tail", score: 0.68 },
      { id: "literal", score: 0.57 },
    ],
    () => searchActivities(db, { keyword: "科学论坛", date: "2026-08-15" }),
  );
  assert.deepEqual(
    results.map((row) => row.youngId),
    ["literal"],
  );
});

test("keep the next literal session above older literal results with higher cosine scores", async () => {
  const previous = event("previous", 3);
  const next = {
    ...event("next", 3),
    startAt: new Date("2027-01-01T03:00:00Z"),
  };
  const { db } = database([previous, next], [previous]);
  const rows = await withVectors([{ id: previous.youngId, score: 0.94 }], () =>
    searchActivities(db, { keyword: "公开课" }),
  );
  assert.deepEqual(
    rows.map((r) => r.youngId),
    ["next", "previous"],
  );
});

test("a dated full title keeps competing sessions without sending an embedding", async () => {
  const { db, calls } = database([event("first", 4), event("second", 4)]);
  let requests = 0;
  const rows = await runWithCloudflareRuntimeEnv(
    {
      AI: {
        run() {
          requests++;
          throw new Error("unexpected embedding");
        },
      },
      AGENT_VECTORS: {},
    },
    () =>
      searchActivities(db, { date: "2026-08-15", keyword: "光学实验室讲习" }),
  );
  assert.equal(requests, 0);
  assert.equal(rows.length, 2);
  assert.equal(calls.length, 1);
});

test("weak semantic matches need title evidence and both paths honor campus aliases", async () => {
  const { db, calls } = database(
    [],
    [{ ...event("near", 0), name: "天文观测入门" }, event("other", 0)],
  );
  const results = await withVectors(
    [
      { id: "near", score: 0.59 },
      { id: "other", score: 0.59 },
    ],
    () => searchActivities(db, { keyword: "南校区 天文 研讨" }),
  );
  assert.deepEqual(
    results.map((r) => r.youngId),
    ["near"],
  );
  assert.equal(calls.length, 2);
  for (const { values } of calls) {
    assert.ok(values.includes("南区"));
    assert.ok(values.includes("南校区"));
  }
});

test("share one query embedding across activity sources and keep notice date precision", async () => {
  const official = event("official", 0);
  const occurrence = "a".repeat(64);
  const notice = {
    ...event("notice", 0),
    activityId: `notice-${occurrence}`,
    youngId: null,
    occurrence,
    startDay: true,
    endDay: true,
    startAt: new Date("2026-08-14T16:00:00Z"),
    endAt: new Date("2026-08-15T16:00:00Z"),
    change: "announcement",
  };
  const { db, calls } = database([], [official, notice]);
  const namespaces: string[] = [];
  let embeddings = 0;
  const rows = await runWithCloudflareRuntimeEnv(
    {
      AI: {
        async run() {
          embeddings++;
          return { data: [Array(1024).fill(0.01)] };
        },
      },
      AGENT_VECTORS: {
        async query(_: number[], { namespace }: { namespace: string }) {
          namespaces.push(namespace);
          return {
            matches: [
              namespace === "event"
                ? { id: official.youngId, score: 0.78 }
                : { id: occurrence, score: 0.81 },
            ],
          };
        },
      },
    },
    () => searchActivities(db, { keyword: "文化交流", date: "2026-08-15" }),
  );
  assert.equal(embeddings, 1);
  assert.deepEqual(namespaces.sort(), ["activity", "event"]);
  assert.deepEqual(
    rows.map((row) => row.activityId),
    [notice.activityId, official.activityId],
  );
  assert.equal(rows[0].href, `/activities/${notice.activityId}`);
  assert.equal(rows[0].youngId, null);
  assert.equal(rows[0].startAt, "2026-08-15T00:00:00+08:00");
  assert.equal(rows[0].endAt, "2026-08-16T00:00:00+08:00");
  assert.equal(rows[0].startDay, true);
  assert.equal(rows[0].endDay, true);
  for (const query of calls) {
    assert.match(query.sql, /UNION ALL/u);
    assert.match(query.sql, /i.kind='activity' AND i."youngId" IS NULL/u);
  }
});

test("only a dated publication lookup can omit its matching calendar year", async () => {
  for (const [keyword, excludeRevisionId, expected] of [
    ["2027新年音乐会", "revision", "新年音乐会"],
    ["2027新年音乐会", undefined, "2027新年音乐会"],
    ["2026新年音乐会", "revision", "2026新年音乐会"],
    ["20270专题", "revision", "20270专题"],
  ] as const) {
    const { db, calls } = database([]);
    await searchActivities(db, {
      date: "2027-01-01",
      keyword,
      excludeRevisionId,
    });
    assert.ok(calls[0].values.includes(expected));
  }
});
