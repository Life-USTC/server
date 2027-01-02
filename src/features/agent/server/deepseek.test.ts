import assert from "node:assert/strict";
import { test } from "node:test";
import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import { type CampusData, campus } from "./campus";
import { type AgentMeter, type AgentStep, createMeter } from "./meter";

const key = "unit-test-deepseek-key";
const signal = new AbortController().signal;
const publicationId = "concert-preview";
const revisionId = "revision-1";
const runId = "183de2bf-0ed0-4869-a4cb-0e41192c62fe";
const event = {
  activityId: "young-event-1",
  youngId: "young-event-1",
  name: "新年音乐会",
};
const body = "2027年1月1日举办新年音乐会，合唱团演出。";
const publicData: CampusData = {
  article: async () => ({
    title: event.name,
    body,
    publishedAt: null,
    revisionId,
  }),
  activities: async (args) => {
    assert.equal(args.keyword, event.name);
    assert.equal(args.excludeRevisionId, revisionId);
    return [event];
  },
  news: async () => [],
};

function createRunMeter(): AgentMeter & { steps: AgentStep[] } {
  return { ...createMeter(), runId, steps: [] };
}

function completion(logId: string, value: unknown) {
  return reply(logId, "stop", { content: JSON.stringify(value) });
}

function reply(logId: string, finishReason: string, message: unknown) {
  return Response.json(
    {
      choices: [{ finish_reason: finishReason, message }],
      usage: {
        prompt_tokens: 20,
        prompt_cache_hit_tokens: 4,
        completion_tokens: 8,
      },
    },
    { headers: { "cf-aig-log-id": logId } },
  );
}

function lookup(name: string, args: Record<string, unknown>) {
  return {
    id: "public-lookup-1",
    type: "function",
    function: { name, arguments: JSON.stringify(args) },
  };
}

type GatewayRequest = {
  url: string;
  init: RequestInit;
  headers: Headers;
  body: {
    response_format?: unknown;
    tool_choice?: unknown;
    tools?: {
      function: {
        name: string;
        strict?: boolean;
        parameters: {
          properties: Record<string, unknown>;
          required?: string[];
          additionalProperties?: false;
        };
      };
    }[];
    messages: {
      role: string;
      content: string | unknown[];
      tool_call_id?: string;
    }[];
  };
};

function fakeGateway(captureContent: "true" | "false", ...replies: Response[]) {
  const requests: GatewayRequest[] = [];
  const env = {
    PUBLICATION_AI_GATEWAY_ID: "unit-test-gateway",
    PUBLICATION_AI_LOG_CONTENT: captureContent,
    AI: {
      async fetch(url: string, init: RequestInit) {
        assert.equal(this, env.AI);
        requests.push({
          url,
          init,
          headers: new Headers(init.headers),
          body: JSON.parse(String(init.body)),
        });
        const response = replies.shift();
        assert.ok(response, "unexpected Gateway request");
        return response;
      },
    },
  };
  return { env, requests };
}

const articleResult = {
  summary: body,
  intent: "announcement",
  tags: [],
  highlights: [],
  items: [],
};

function submittedAnalysis(
  logId: string,
  result: Record<string, unknown> = articleResult,
) {
  return reply(logId, "tool_calls", {
    content: null,
    tool_calls: [lookup("submit_analysis", result)],
  });
}

test("public article Gateway requests share the trace ID and capture model and tool content in order", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    assert.fail("unexpected direct request"),
  );
  const call = lookup("search_activities", {
    keyword: event.name,
    date: null,
    time: null,
  });
  const eventResult = {
    ...articleResult,
    items: [
      {
        kind: "activity",
        change: "announcement",
        related: null,
        title: event.name,
        start: "2027-01-01",
        end: null,
        locations: [],
        audiences: [],
        tags: [],
        action: null,
        evidence: body,
        imageId: null,
        youngId: event.youngId,
        linkEvidence: null,
      },
    ],
  };
  const { env, requests } = fakeGateway(
    "true",
    reply("gateway-log-1", "tool_calls", { content: null, tool_calls: [call] }),
    submittedAnalysis("gateway-log-2", eventResult),
  );
  const meter = createRunMeter();

  const result = await runWithCloudflareRuntimeEnv(env, () =>
    campus({ publicationId }, publicData, key, signal, undefined, meter),
  );

  assert.ok(result && "proposal" in result);
  assert.equal(result.proposal.summary, body);
  assert.equal(result.proposal.items[0].youngId, event.youngId);
  assert.deepEqual(result.eventChoices, [event.youngId]);
  assert.deepEqual(result.usage, { input: 40, cached: 8, output: 16 });
  assert.equal(requests.length, 2);
  for (const [index, request] of requests.entries()) {
    assert.equal(
      request.url,
      "https://workers-binding.ai/ai-gateway/gateways/unit-test-gateway/deepseek/beta/chat/completions",
    );
    assert.equal(request.body.response_format, undefined);
    assert.equal(request.body.tool_choice, "required");
    assert.deepEqual(
      request.body.tools?.map(({ function: fn }) => fn.name).sort(),
      ["search_activities", "submit_analysis"],
    );
    for (const { function: fn } of request.body.tools ?? []) {
      assert.equal(fn.strict, true);
      assert.equal(fn.parameters.additionalProperties, false);
      assert.deepEqual(
        fn.parameters.required?.toSorted(),
        Object.keys(fn.parameters.properties).sort(),
      );
    }
    assert.equal(request.init.method, "POST");
    assert.equal(request.init.redirect, "manual");
    assert.equal(request.init.signal, signal);
    assert.equal(request.headers.get("authorization"), `Bearer ${key}`);
    assert.equal(request.headers.has("cf-aig-authorization"), false);
    assert.equal(request.headers.get("cf-aig-skip-cache"), "true");
    assert.equal(request.headers.get("cf-aig-max-attempts"), "1");
    assert.equal(request.headers.get("cf-aig-no-wholesale"), "true");
    assert.equal(request.headers.get("cf-aig-collect-log-payload"), "true");
    assert.deepEqual(JSON.parse(request.headers.get("cf-aig-metadata") ?? ""), {
      trace_id: runId.replaceAll("-", ""),
      publication_id: publicationId,
      revision_id: revisionId,
      round: index + 1,
    });
  }
  assert.deepEqual(
    requests[1].body.messages.find(({ role }) => role === "tool"),
    {
      role: "tool",
      tool_call_id: call.id,
      content: JSON.stringify({ results: [event], more: false }),
    },
  );
  const [before, tool, after] = meter.steps;
  assert.deepEqual(
    meter.steps.map(({ operation }) => operation),
    ["chat", "execute_tool", "chat"],
  );
  assert.equal(before.gatewayLogId, "gateway-log-1");
  assert.equal(after.gatewayLogId, "gateway-log-2");
  assert.deepEqual(before.chat?.message?.tool_calls, [call]);
  assert.deepEqual(tool.tool, {
    id: call.id,
    arguments: call.function.arguments,
    result: JSON.stringify({ results: [event], more: false }),
  });
  assert.equal(after.chat?.message?.content, null);
  const submitted = after.chat.message?.tool_calls?.[0];
  assert.equal(submitted?.function.name, "submit_analysis");
  assert.deepEqual(JSON.parse(submitted.function.arguments), eventResult);
  assert.doesNotMatch(JSON.stringify(meter), new RegExp(key, "u"));
});

test("reject free-form answers and submissions mixed with a lookup", async () => {
  for (const invalid of [
    reply("free-form", "stop", { content: JSON.stringify(articleResult) }),
    reply("mixed", "tool_calls", {
      content: null,
      tool_calls: [
        lookup("search_activities", { keyword: event.name }),
        lookup("submit_analysis", articleResult),
      ],
    }),
  ]) {
    const { env, requests } = fakeGateway("true", invalid);
    const meter = createRunMeter();
    await assert.rejects(
      runWithCloudflareRuntimeEnv(env, () =>
        campus({ publicationId }, publicData, key, signal, undefined, meter),
      ),
      /invalid submission/,
    );
    assert.equal(requests.length, 1);
    assert.deepEqual(meter.trace, []);
  }
});

test("a roundup with four requested lookups executes three and can still submit", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    assert.fail("unexpected direct request"),
  );
  const lookups = [1, 2, 3, 4].map((index) => ({
    ...lookup("search_activities", {
      keyword: event.name,
      date: null,
      time: null,
    }),
    id: `lookup-${index}`,
  }));
  const { env, requests } = fakeGateway(
    "true",
    reply("gateway-log-1", "tool_calls", {
      content: null,
      tool_calls: lookups,
    }),
    submittedAnalysis("gateway-log-2"),
  );
  const meter = createRunMeter();
  const result = await runWithCloudflareRuntimeEnv(env, () =>
    campus({ publicationId }, publicData, key, signal, undefined, meter),
  );

  assert.ok(result && "proposal" in result);
  assert.deepEqual(meter.trace, Array(3).fill("search_activities"));
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.tool_choice, "required");
  assert.deepEqual(
    requests[1].body.tools?.map(({ function: fn }) => [fn.name, fn.strict]),
    [["submit_analysis", true]],
  );
});

test("Gateway metadata survives disabled content capture and poster analysis", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    assert.fail("unexpected direct request"),
  );
  const poster = { id: "test-poster", url: "data:image/png;base64,YQ==" };
  const imageData: CampusData = {
    ...publicData,
    article: async () => ({
      title: event.name,
      body,
      publishedAt: null,
      revisionId,
      imageIds: [poster.id],
    }),
    posters: async () => [poster],
  };
  for (const [captureContent, source] of [
    ["false", publicData],
    ["true", imageData],
  ] as const) {
    const { env, requests } = fakeGateway(
      captureContent,
      submittedAnalysis("gateway-log"),
    );
    const meter = createRunMeter();
    await runWithCloudflareRuntimeEnv(env, () =>
      campus({ publicationId }, source, key, signal, undefined, meter),
    );

    assert.equal(meter.publicArticle?.captureContent, false);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].headers.get("cf-aig-collect-log"), "true");
    assert.equal(
      requests[0].headers.get("cf-aig-collect-log-payload"),
      "false",
    );
    assert.equal(
      requests[0].body.messages.some(({ content }) => Array.isArray(content)),
      source === imageData,
    );
    assert.equal(meter.steps[0].gatewayLogId, "gateway-log");
    assert.equal(meter.steps[0].chat, undefined);
  }
});

test("a question bypasses the configured Gateway and does not capture messages", async (t) => {
  const { env, requests } = fakeGateway("true");
  const call = lookup("search_news", { query: event.name });
  const answer = { answer: "有一场音乐会。", sources: [publicationId] };
  const replies = [
    reply("unexpected-log-1", "tool_calls", {
      content: null,
      tool_calls: [call],
    }),
    completion("unexpected-log-2", answer),
  ];
  const directFetch = t.mock.method(
    globalThis,
    "fetch",
    async (url: string) => {
      assert.equal(url, "https://api.deepseek.com/chat/completions");
      const response = replies.shift();
      assert.ok(response, "unexpected direct request");
      return response;
    },
  );
  const meter = createRunMeter();
  const result = await runWithCloudflareRuntimeEnv(env, () =>
    campus(
      { question: "音乐会几点开始？" },
      {
        ...publicData,
        news: async () => [{ id: publicationId, title: event.name }],
      },
      key,
      signal,
      undefined,
      meter,
    ),
  );

  assert.ok(result && "answer" in result);
  assert.equal(result.answer, answer.answer);
  assert.equal(directFetch.mock.callCount(), 2);
  assert.equal(requests.length, 0);
  assert.equal(meter.publicArticle, undefined);
  assert.ok(
    meter.steps.every(
      ({ chat, tool, gatewayLogId }) => !chat && !tool && !gatewayLogId,
    ),
  );
});

test("an opted-in Gateway failure does not fall back to a direct model request", async (t) => {
  const { env, requests } = fakeGateway(
    "true",
    new Response(null, {
      status: 307,
      headers: {
        location: "https://redirect.invalid",
        "cf-aig-log-id": "failed-log",
      },
    }),
  );
  const directFetch = t.mock.method(globalThis, "fetch", async () =>
    assert.fail("unexpected direct request"),
  );
  const meter = createRunMeter();

  await assert.rejects(
    runWithCloudflareRuntimeEnv(env, () =>
      campus({ publicationId }, publicData, key, signal, undefined, meter),
    ),
    /provider failure/u,
  );
  assert.equal(directFetch.mock.callCount(), 0);
  assert.equal(requests.length, 1);
  assert.equal(meter.steps[0].error, "provider");
  assert.equal(meter.steps[0].gatewayLogId, "failed-log");
  assert.equal(meter.steps[0].chat?.message, undefined);
});

test("the scheduled poster check sees only cited images, with a separate Gateway receipt and no captured content", async () => {
  const poster = { id: "c".repeat(64), url: "data:image/png;base64,YQ==" };
  const other = { id: "d".repeat(64), url: "data:image/png;base64,Yg==" };
  const source: CampusData = {
    ...publicData,
    article: async () => ({
      title: "original headline",
      body: "",
      imageIds: [poster.id, other.id],
      revisionId,
      publishedAt: null,
    }),
    posters: async () => [poster, other],
  };
  const reading = {
    kind: "service_change",
    imageId: poster.id,
    when: "2027年1月1日",
    place: "实验楼",
    subject: "调整开放时间",
  };
  const draft = {
    ...articleResult,
    items: [
      {
        imageId: reading.imageId,
        kind: reading.kind,
        title: reading.subject,
        change: "announcement",
        start: "2027-01-01",
        end: null,
        locations: [reading.place],
        action: null,
        related: null,
        youngId: null,
        audiences: [],
        tags: [],
        evidence: "only the first pass sees this",
      },
    ],
  };
  for (const success of [true, false]) {
    const { env, requests } = fakeGateway(
      "true",
      submittedAnalysis("first", draft),
      success
        ? reply("second", "tool_calls", {
            content: null,
            tool_calls: [
              lookup("transcribe_schedule", {
                readings: [reading, { ...reading, imageId: other.id }],
              }),
            ],
          })
        : new Response(null, { status: 502 }),
    );
    const meter = createRunMeter();
    const result = await runWithCloudflareRuntimeEnv(env, () =>
      campus({ publicationId }, source, key, signal, undefined, meter, {
        verifyPosters: true,
      }),
    );
    assert.ok(result && "proposal" in result);
    assert.deepEqual(result.proposal.items, draft.items);
    assert.deepEqual(
      result.proposal.posterReadings,
      success ? [reading] : undefined,
    );
    assert.equal(requests.length, 2);
    const check = requests[1];
    const messages = JSON.stringify(check.body.messages);
    for (const excluded of [
      other.id,
      other.url,
      body,
      "original headline",
      "only the first pass sees this",
    ])
      assert.ok(!messages.includes(excluded));
    assert.ok(messages.includes(poster.url));
    assert.deepEqual(
      check.body.tools?.map((t) => t.function.name),
      ["transcribe_schedule"],
    );
    assert.equal(check.headers.get("cf-aig-collect-log-payload"), "false");
    const metadata = JSON.parse(check.headers.get("cf-aig-metadata") ?? "{}");
    assert.equal(metadata.round, 2);
    assert.equal(metadata.stage, "transcribe_schedule");
    assert.ok(meter.steps.every((s) => !s.chat && !s.tool));
    if (success) assert.equal(result.usage.input, 40);
  }
});
