import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import {
  eventVectorText,
  indexAgentSearch,
  itemVectorText,
} from "./search-index";

const event = {
  youngId: "event-id",
  name: " ＡＩ  分享会 ",
  department: "图书馆",
  organizer: "图书馆",
  location: " 西区礼堂 ",
};
const activity = {
  occurrence: "z".repeat(64),
  revisionId: "revision-activity",
  position: 1,
  title: " 交流活动 ",
  tags: ["交流"],
  locations: ["西区"],
  audiences: ["师生"],
  action: null,
};
const item = {
  revisionId: "revision-id",
  position: 2,
  title: " 应急维修 ",
  tags: ["维修", "应急维修"],
  locations: ["西区"],
  audiences: ["师生"],
  action: "  注意   通行 ",
};

function ledger() {
  const queries: Prisma.Sql[] = [];
  const db = {
    async $queryRaw(query: Prisma.Sql) {
      queries.push(query);
      const sql = query.sql.trimStart();
      if (sql.startsWith("SELECT")) {
        if (sql.includes('FROM "YoungEvent"')) return [event];
        return sql.startsWith("SELECT occurrence,") ? [activity] : [item];
      }
      return [{ indexed: 1 }];
    },
  } as unknown as PrismaClient;
  return { db, queries };
}

function vectorBindings(accepted = true) {
  const inputs: string[] = [];
  const upserts: { id: string; namespace?: string; values: number[] }[][] = [];
  return {
    inputs,
    upserts,
    env: {
      AI: {
        async run(model: string, input: { text: string[] }) {
          assert.equal(model, "@cf/baai/bge-m3");
          inputs.push(...input.text);
          return { data: input.text.map(() => Array<number>(1024).fill(0.01)) };
        },
      },
      AGENT_VECTORS: {
        async upsert(rows: (typeof upserts)[number]) {
          upserts.push(rows);
          return { mutationId: accepted ? "accepted" : "" };
        },
        async query() {
          return { matches: [] };
        },
      },
    },
  };
}

test("use public text fields, once each, with predictable size limits", () => {
  assert.equal(eventVectorText(event), "AI 分享会\n图书馆\n西区礼堂");
  assert.equal(itemVectorText(item), "应急维修\n维修\n西区\n师生\n注意 通行");
  const name = "文".repeat(256);
  assert.equal(
    eventVectorText({ ...event, name: `${name}末` }).split("\n")[0],
    name,
  );
});

test("index eligible events and current public statements with conditional checkpoints", async () => {
  const { db, queries } = ledger();
  const { env, inputs, upserts } = vectorBindings();
  const result = await runWithCloudflareRuntimeEnv(env, () =>
    indexAgentSearch(db),
  );
  assert.deepEqual(result, { events: 1, items: 1, activities: 1 });
  assert.deepEqual(
    inputs.sort(),
    [
      eventVectorText(event),
      itemVectorText(item),
      itemVectorText(activity),
    ].sort(),
  );
  assert.deepEqual(upserts.map(([doc]) => [doc.namespace, doc.id]).sort(), [
    ["activity", activity.occurrence],
    ["event", "event-id"],
    ["item", "revision-id:2"],
  ]);
  assert.ok(
    queries.every((query) => query.sql.includes('"searchEmbeddingVersion"')),
  );
  assert.match(queries[0].sql, /WHERE NOT "sourceMissing"/u);
  assert.match(queries[1].sql, /p\."deletedAt" IS NULL/u);
  assert.match(queries[1].sql, /i.kind <> 'activity'/u);
  assert.match(queries[2].sql, /i.kind='activity' AND i."youngId" IS NULL/u);
  for (const query of queries.slice(3)) {
    assert.match(query.sql, /IS NOT DISTINCT FROM ROW/u);
    assert.match(query.sql, /THEN .*::smallint ELSE NULL END/u);
  }
});

test("skip database work without Vectorize and preserve pending rows on upsert failure", async () => {
  const { db, queries } = ledger();
  assert.equal(await indexAgentSearch(db), undefined);
  assert.equal(queries.length, 0);
  const { env } = vectorBindings(false);
  await assert.rejects(
    runWithCloudflareRuntimeEnv(env, () => indexAgentSearch(db)),
    /Missing agent vector mutation ID/u,
  );
  assert.equal(queries.length, 3);
  assert.ok(queries.every((query) => !query.sql.includes("UPDATE")));
});
