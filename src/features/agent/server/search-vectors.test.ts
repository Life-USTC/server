import assert from "node:assert/strict";
import { test } from "node:test";
import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import { agentNeighbors } from "./search-vectors";
import { searchWords } from "./search-words";

test("segmentation normalizes width, deduplicates and avoids partial long conjunctions", () => {
  assert.deepEqual(searchWords("ＡＩ AI lab LAB"), ["ai", "lab"]);
  assert.deepEqual(
    searchWords("one two three four five six seven eight nine"),
    [],
  );
});

test("skip identifiers, URLs and malformed vectors before querying an index", async () => {
  let requests = 0;
  let searches = 0;
  await runWithCloudflareRuntimeEnv(
    {
      AI: {
        run: async () => {
          requests++;
          return { data: [[0.5]] };
        },
      },
      AGENT_VECTORS: {
        query: async () => {
          searches++;
          return { matches: [] };
        },
      },
    },
    async () => {
      for (const query of [
        "",
        "https://example.org",
        "a@example.org",
        "123456789",
        "a".repeat(26),
        "文".repeat(81),
      ]) {
        assert.deepEqual(await agentNeighbors("event", query), []);
      }
      assert.equal(requests, 0);
      assert.deepEqual(await agentNeighbors("item", "校园讲座"), []);
    },
  );
  assert.equal(requests, 1);
  assert.equal(searches, 0);
});

test("only return candidate IDs and finite scores from a bounded namespace search", async () => {
  let options: unknown;
  const rows = await runWithCloudflareRuntimeEnv(
    {
      AI: { run: async () => ({ data: [Array(1024).fill(0.1)] }) },
      AGENT_VECTORS: {
        query: async (_: number[], queryOptions: unknown) => {
          options = queryOptions;
          return {
            matches: [
              { id: "match", score: 0.76, values: [1] },
              { id: "invalid", score: NaN },
            ],
          };
        },
      },
    },
    () => agentNeighbors("item", "公开讲座"),
  );
  assert.deepEqual(options, {
    namespace: "item",
    topK: 50,
    returnValues: true,
  });
  assert.deepEqual(rows, [{ id: "match", score: 0.76 }]);
});
