import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import { datedQuestion } from "./dated-question";
import { relatedItems, reviewedTerms } from "./reviewed-search";

test("reviewed signals keep all requested concepts without per-query rules", () => {
  assert.deepEqual(reviewedTerms("东区哪里要停水"), reviewedTerms("东区停水"));
  const terms = reviewedTerms("高新校区 校车");
  assert.ok(terms.some((g) => g.includes("高新园区")));
  assert.ok(terms.some((g) => g.includes("班车")));
  assert.deepEqual(reviewedTerms("哪里可以找实习"), [["实习"]]);
  assert.deepEqual(reviewedTerms("Carbon Storage"), [["carbon"], ["storage"]]);
  assert.deepEqual(reviewedTerms("100%"), [["100%"]]);
});

test("a single calendar day scopes a full subject without assuming a year", () => {
  const dated = datedQuestion("东区光华实验楼1月9日下午还要停水吗？");
  assert.deepEqual(dated, {
    topic: "东校区 光华实验楼 停水",
    year: undefined,
    month: "01",
    day: "09",
    from: 720,
    until: 1080,
  });
  assert.deepEqual(datedQuestion("2027年1月9日下午东校区的光华实验楼停水"), {
    ...dated,
    year: "2027",
  });
  assert.deepEqual(datedQuestion("高新园区光谱成像 2028-02-29 18:15"), {
    topic: "高新校区 光谱成像",
    year: "2028",
    month: "02",
    day: "29",
    from: 1095,
    until: 1096,
  });
  assert.equal(
    datedQuestion("西区１月９日有哪些报告会")?.topic,
    "西校区 报告会",
  );
  assert.equal(datedQuestion("１月９日下午茶分享会")?.topic, "下午茶分享会");
  assert.equal(datedQuestion("2月29日的讲座")?.from, 0);
});

test("keep non-calendar, ambiguous, excluded and literal queries on their existing path", () => {
  for (const query of [
    "2027年2月29日报告会",
    "0000-04-01 报告会",
    "1月32日讲座",
    "1月9日到1月11日的展览",
    "1月9日",
    "1月9日不要讲座",
    "1月9日 100%",
    "https://example.org/2027-02-10",
    "202701-02-10 演讲",
    "1月9日 甲 乙 丙 丁 戊 己",
    "最近科技活动周",
  ])
    assert.equal(datedQuestion(query), undefined, query);
});

function itemLookup() {
  const calls: Prisma.Sql[] = [];
  const db = {
    async $queryRaw(query: Prisma.Sql) {
      calls.push(query);
      return calls.length === 1
        ? [{ occurrence: "academic-session", score: 2 }]
        : [
            {
              occurrence: "academic-session",
              publicationId: "latest-notice",
              title: "分享会取消",
              state: "cancelled",
              kind: "activity",
              change: "cancelled",
              locations: [],
              startsAt: null,
              endsAt: null,
              publishedAt: null,
              youngId: null,
            },
          ];
    },
  } as unknown as Prisma.TransactionClient;
  return { calls, db };
}

test("merge segmented keywords and visible vector statements by occurrence", async () => {
  const { calls, db } = itemLookup();
  const rows = await runWithCloudflareRuntimeEnv(
    {
      AI: {
        async run() {
          return { data: [Array.from({ length: 1024 }, () => 0.03)] };
        },
      },
      AGENT_VECTORS: {
        async query(_vector: number[], { namespace }: { namespace: string }) {
          assert.equal(namespace, "item");
          return {
            matches: [
              { id: "enabled-revision:0", score: 0.84 },
              { id: "bad:key:0", score: 0.95 },
              { id: "weak-revision:3", score: 0.4 },
            ],
          };
        },
        async upsert() {
          return { mutationId: "index-write" };
        },
      },
    },
    () => relatedItems(db, "校史讲座2027年2月1日"),
  );
  assert.equal(rows[0].state, "cancelled");
  assert.equal(rows[0].publicationId, "latest-notice");
  assert.equal(calls.length, 2);
  assert.ok(calls[0].values.includes("校史"));
  assert.ok(calls[0].values.includes("讲座"));
  for (const query of calls) assert.match(query.sql, /OVERLAPS/u);
  assert.match(calls[1].sql, /DISTINCT ON \(ci.occurrence\)/u);
  assert.match(calls[1].sql, /i\."searchEmbeddingVersion"/u);
  assert.match(calls[1].sql, /LIMIT 7/u);
  assert.match(calls[1].values.join("\n"), /enabled-revision/u);
  assert.doesNotMatch(calls[1].values.join("\n"), /bad:key|weak-revision/u);
});

test("return keyword candidates if embeddings fail", async () => {
  const { calls, db } = itemLookup();
  let vectorQueries = 0;
  const rows = await runWithCloudflareRuntimeEnv(
    {
      AI: {
        async run() {
          throw new Error("Workers AI unavailable");
        },
      },
      AGENT_VECTORS: {
        async query() {
          vectorQueries++;
          return { matches: [] };
        },
        async upsert() {
          return { mutationId: "index-write" };
        },
      },
    },
    () => relatedItems(db, "校史讲座"),
  );
  assert.equal(rows[0].occurrence, "academic-session");
  assert.equal(vectorQueries, 0);
  assert.doesNotMatch(calls[1].sql, /searchEmbeddingVersion/u);
});
