import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import { searchEvents } from "./event-search";

type VectorMatch = { id: string; score: number };
function withVectors<T>(matches: VectorMatch[], search: () => Promise<T>) {
  return runWithCloudflareRuntimeEnv(
    {
      AI: { run: async () => ({ data: [Array(1024).fill(0.03)] }) },
      AGENT_VECTORS: {
        async query(_: number[], options: { namespace?: string }) {
          assert.equal(options.namespace, "event");
          return { matches };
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
    youngId,
    name: youngId,
    startAt: new Date("2026-08-15T04:30:00Z"),
    endAt: null,
    applyEndAt: null,
    location: null,
    organizer: null,
    active: true,
    eligible: true,
    exactTime,
    lexical,
  };
}

function database(...results: ReturnType<typeof event>[][]) {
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
    () => searchEvents(db, { keyword: "光学实验室讲习" }),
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
      searchEvents(db, {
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
    const result = await searchEvents(db, args);
    assert.equal(result.length, 7);
    assert.equal(calls.length, 1);
  }
});

test("skip SQL for empty filters and reject an invalid explicit date", async () => {
  const { db, calls } = database();
  assert.deepEqual(await searchEvents(db, {}), []);
  await assert.rejects(searchEvents(db, { date: "2026-02-30" }), RangeError);
  assert.equal(calls.length, 0);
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
    () => searchEvents(db, { keyword: "科学论坛", date: "2026-08-15" }),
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
    searchEvents(db, { keyword: "公开课" }),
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
    () => searchEvents(db, { date: "2026-08-15", keyword: "光学实验室讲习" }),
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
    () => searchEvents(db, { keyword: "南校区 天文 研讨" }),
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
