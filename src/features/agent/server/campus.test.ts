import assert from "node:assert/strict";
import { test } from "node:test";
import { type CampusData, campus, campusTools } from "./campus";
import { handleAgent } from "./handler";

const data: CampusData = {
  article: async () => ({
    title: "停水",
    body: "明天停水",
    publishedAt: null,
    revisionId: "rev",
  }),
  events: async () => [{ youngId: "e1", name: "讲座" }],
  news: async () => [{ id: "n1", title: "停水" }],
};
function run(
  input: Parameters<typeof campus>[0],
  value: unknown,
  names: string[] = [],
) {
  const transport = async () => {
    const name = names.shift();
    const message = name
      ? {
          content: null,
          tool_calls: [
            {
              id: "c",
              type: "function",
              function: {
                name,
                arguments: JSON.stringify(
                  name === "search_events"
                    ? { keyword: "讲座" }
                    : { query: "停水" },
                ),
              },
            },
          ],
        }
      : { content: JSON.stringify(value) };
    return Response.json({
      choices: [{ message, finish_reason: name ? "tool_calls" : "stop" }],
      usage: { prompt_tokens: 20, completion_tokens: 2 },
    });
  };
  return campus(
    input,
    data,
    "key",
    new AbortController().signal,
    transport as typeof fetch,
  );
}
test("private entry rejects missing credentials and mixed inputs", async () => {
  const request = (token: string) =>
    new Request("https://test/_internal/agent", {
      method: "POST",
      headers: { "x-campus-agent-key": token },
      body: JSON.stringify({ question: "q", publicationId: "p" }),
    });
  assert.equal((await handleAgent(request(""), data)).status, 503);
  assert.equal(
    (await handleAgent(request("wrong"), data, "right", "key")).status,
    401,
  );
  assert.equal(
    (await handleAgent(request("right"), data, "right", "key")).status,
    400,
  );
});
test("answers use actual tool receipts and cumulative usage", async () => {
  const input = { question: "停水" };
  const answer = { answer: "通知", sources: ["n1"] };
  const r = await run(input, answer, ["search_news"]);
  assert.ok(r && "sources" in r);
  assert.deepEqual(
    { sources: r.sources, usage: r.usage },
    {
      sources: ["/news/n1"],
      usage: { input: 40, cached: 0, output: 4 },
    },
  );
  await assert.rejects(run(input, answer, ["search_events"]), /unknown source/);
  await assert.rejects(run(input, answer, ["write"]), /unavailable tool/);
  await assert.rejects(
    run(input, answer, Array(4).fill("search_news")),
    /budget/,
  );
});
test("service changes must quote the actual revision and cannot link events", async () => {
  const input = { publicationId: "p" };
  const item = {
    kind: "service_change",
    tags: [],
    imageId: null,
    action: null,
    related: null,
    change: "announcement",
    title: "停水",
    start: null,
    end: null,
    locations: [],
    audiences: [],
    evidence: "明天停水",
    youngId: null,
  };
  const analysis = {
    intent: "change",
    highlights: [],
    summary: "通知",
    tags: [],
    items: [item],
  };
  const r = await run(input, analysis);
  assert.ok(r && "revisionId" in r);
  assert.deepEqual(
    { revisionId: r.revisionId, status: r.status },
    {
      revisionId: "rev",
      status: "candidate",
    },
  );
  await assert.rejects(
    run(input, { ...analysis, items: [{ ...item, evidence: "停电" }] }),
    /evidence/,
  );
  await assert.rejects(
    run(input, { ...analysis, items: [{ ...item, youngId: "e1" }] }, [
      "search_events",
    ]),
    /evidence/,
  );
});
test("skip empty bodies without inference", async () => {
  assert.deepEqual(
    await campus(
      { publicationId: "p" },
      {
        ...data,
        article: async () => ({
          title: "海报",
          body: "",
          publishedAt: null,
          revisionId: "r",
        }),
      },
      "",
      new AbortController().signal,
    ),
    { status: "needs_review", revisionId: "r" },
  );
});

test("news tools and publication analysis use the same local day across a UTC year boundary", async () => {
  const timestamp = new Date("2026-12-31T16:15:00Z");
  const expected = "2027-01-01T00:15:00+08:00";
  const row = { id: "p", title: "开馆时间", publishedAt: timestamp };
  const input: CampusData = {
    ...data,
    article: async () => ({ ...row, revisionId: "r", body: "明天开馆" }),
    news: async () => [
      row,
      { id: "undated", title: "开放时间待定", publishedAt: null },
    ],
  };
  const { tools } = campusTools(input);
  const search = await tools.get("search_news")?.execute({ query: "开馆" });
  assert.deepEqual(
    JSON.parse(JSON.stringify(search)).map(
      (article: { publishedAt: string | null }) => article.publishedAt,
    ),
    [expected, null],
  );
  const detail = await tools.get("read_news")?.execute({ id: "p" });
  assert.equal(JSON.parse(JSON.stringify(detail)).publishedAt, expected);
  const transport: typeof fetch = (async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    assert.equal(
      JSON.parse(request.messages.at(-1).content).publishedAt,
      expected,
    );
    const content = JSON.stringify({
      intent: "announcement",
      summary: "开放时间",
      tags: [],
      items: [],
      highlights: [],
    });
    return Response.json({
      choices: [{ message: { content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 12, completion_tokens: 7 },
    });
  }) as typeof fetch;
  const result = await campus(
    { publicationId: "p" },
    input,
    "key",
    new AbortController().signal,
    transport,
  );
  assert.ok(result && "proposal" in result);
});
