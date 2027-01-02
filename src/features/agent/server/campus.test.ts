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
  activities: async () => [{ activityId: "e1", youngId: "e1", name: "讲座" }],
  news: async () => [{ id: "n1", title: "停水" }],
};
function run(
  input: Parameters<typeof campus>[0],
  value: unknown,
  names: string[] = [],
  source = data,
) {
  const transport = async () => {
    const name =
      names.shift() ??
      ("publicationId" in input ? "submit_analysis" : undefined);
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
                  name === "submit_analysis"
                    ? value
                    : name === "search_activities"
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
    source,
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
  await assert.rejects(
    run(input, answer, ["search_activities"]),
    /unknown source/,
  );
  await assert.rejects(run(input, answer, ["write"]), /unavailable tool/);
  await assert.rejects(
    run(input, answer, Array(4).fill("search_news")),
    /budget/,
  );
});
test("search tools only register the six visible results as evidence", async () => {
  const ids = [1, 2, 3, 4, 5, 6, 7];
  const { tools, known, titles, eventsSeen, related, followable } = campusTools(
    {
      ...data,
      activities: async () =>
        ids.map((i) => ({
          activityId: `e${i}`,
          youngId: `e${i}`,
          name: "讲座",
        })),
      related: async () =>
        ids.map((i) => ({
          occurrence: `o${i}`,
          publicationId: `s${i}`,
          kind: "service_change",
          state: "upcoming",
        })),
      news: async () => ids.map((i) => ({ id: `n${i}`, title: "讲座" })),
      briefs: async (publicationIds) => {
        assert.deepEqual(
          publicationIds,
          ids.slice(0, 6).map((i) => `n${i}`),
        );
        return new Map();
      },
    },
  );
  for (const [name, args] of [
    ["search_activities", { keyword: "讲座" }],
    ["search_items", { query: "讲座" }],
    ["search_news", { query: "讲座" }],
  ] as const) {
    const find = tools.get(name);
    assert.ok(find);
    const page = JSON.parse(JSON.stringify(await find.execute(args)));
    assert.equal(page.results.length, 6);
    assert.equal(page.more, true);
  }
  for (const id of ["e7", "s7", "n7"]) {
    assert.equal(known.has(id), false);
    assert.equal(titles.has(id), false);
  }
  assert.deepEqual(
    [...eventsSeen],
    ids.slice(0, 6).map((i) => `e${i}`),
  );
  assert.equal(related.has("o7"), false);
  assert.equal(followable.has("s7"), false);
  await assert.rejects(
    async () => tools.get("read_news")?.execute({ id: "n7" }),
    /unknown article/u,
  );
});
test("escaped result text stays below the runtime limit and cannot expose undisplayed IDs", async () => {
  const large = "\0".repeat(1000);
  const { tools, known } = campusTools({
    ...data,
    news: async () =>
      Array.from({ length: 6 }, (_, i) => ({
        id: `n${i}`,
        title: large,
        summary: large,
      })),
  });
  const content = JSON.stringify(
    await tools.get("search_news")?.execute({ query: "活动" }),
  );
  assert.ok(content.length <= 7000);
  const page = JSON.parse(content);
  assert.ok(page.results.length > 0 && page.results.length < 6);
  assert.equal(page.more, true);
  assert.deepEqual(
    [...known.keys()],
    page.results.map((row: { id: string }) => row.id),
  );
});
const announcement = {
  tags: [],
  imageId: null,
  action: null,
  related: null,
  change: "announcement",
  end: null,
  locations: [],
  audiences: [],
};
test("service changes must quote the actual revision and cannot link events", async () => {
  const input = { publicationId: "p" };
  const item = {
    ...announcement,
    kind: "service_change",
    title: "停水",
    start: null,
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
      "search_activities",
    ]),
    /evidence/,
  );
});
test("a lecture proposal can only link a Young session returned by its lookup", async () => {
  const body = "2027年1月6日19时举办讲座";
  const source = {
    ...data,
    article: async () => ({
      title: "讲座预告",
      body,
      publishedAt: null,
      revisionId: "rev",
    }),
  };
  const item = {
    ...announcement,
    kind: "activity",
    title: "讲座",
    start: "2027-01-06T19:00",
    evidence: body,
  };
  const suggest = (youngId: string | null, tools = ["search_activities"]) =>
    run(
      { publicationId: "lecture" },
      {
        intent: "announcement",
        summary: body,
        highlights: [],
        tags: [],
        items: [{ ...item, youngId }],
      },
      tools,
      source,
    );
  const result = await suggest("e1");
  assert.ok(result && "proposal" in result);
  assert.equal(result.proposal.items[0].youngId, "e1");
  await assert.rejects(suggest("e2"), /unverified event evidence/);
  await assert.rejects(suggest(null, []), /missing lookup/);
  const recovered = await suggest("e1", [
    "submit_analysis",
    "search_activities",
  ]);
  assert.ok(recovered && "proposal" in recovered);
  assert.deepEqual(recovered.trace, ["search_activities"]);
  assert.equal(recovered.usage.input, 60);
  assert.equal(recovered.proposal.items[0].youngId, "e1");
  await assert.rejects(
    suggest("e2", ["submit_analysis", "search_activities"]),
    /unverified event evidence/,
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
    { status: "missing_source", revisionId: "r" },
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
    JSON.parse(JSON.stringify(search)).results.map(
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
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: "submit",
                type: "function",
                function: { name: "submit_analysis", arguments: content },
              },
            ],
          },
          finish_reason: "tool_calls",
        },
      ],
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

test("a short article can survive an unavailable picture without a poster receipt", async () => {
  const failed = Object.assign(Error("unavailable"), {
    code: "publication_image_origin_error",
  });
  const imagePost = {
    ...data,
    posters: async () => {
      throw failed;
    },
    article: async () => ({
      revisionId: "rev",
      title: "停水",
      body: "明天停水",
      publishedAt: null,
      imageIds: ["f".repeat(64)],
    }),
  };
  const value = {
    intent: "announcement",
    summary: "明天停水",
    tags: [],
    highlights: [],
    items: [],
  };
  const result = await run({ publicationId: "p" }, value, [], imagePost);
  assert.ok(result && "proposal" in result);
  assert.equal(result.proposal.unavailableImages, true);
  assert.deepEqual(result.proposal.imageIds, []);
  await assert.rejects(
    run({ publicationId: "p" }, value, [], {
      ...imagePost,
      article: async () => ({ ...(await imagePost.article()), body: "" }),
    }),
    /unavailable/,
  );
});

test("article lookup accepts a complete long title within the statement bound", async () => {
  const keyword =
    "A Research Seminar on the Development of Modern Methods for Interdisciplinary Research";
  const { tools } = campusTools(
    {
      ...data,
      activities: async (args) => {
        assert.equal(args.keyword, keyword);
        return [];
      },
    },
    false,
  );
  const lookup = tools.get("search_activities");
  assert.ok(lookup);
  await lookup.execute({ keyword });
  assert.throws(() => lookup.execute({ keyword: "x".repeat(161) }));
});
