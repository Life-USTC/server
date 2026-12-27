import assert from "node:assert/strict";
import { test } from "node:test";
import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import type { AgentStep } from "./meter";
import { recordAgentRun } from "./run-telemetry";

const start = new Date("2026-12-28T00:00:00.000Z");
const run = {
  id: "9802686f-bbc5-41b9-96cb-8a0d306d71ba",
  purpose: "web",
  version: 1,
  start,
  end: new Date(+start + 240),
  status: "failed" as const,
  problem: "timeout",
  meter: {
    model: "deepseek-flash",
    trace: ["read_news", "unsupported-tool"],
    usage: { input: 200, cached: 80, output: 48 },
    steps: [
      {
        operation: "chat",
        name: "deepseek-flash",
        start: +start,
        end: +start + 80,
        usage: { input: 200, cached: 80, output: 48 },
      },
      {
        operation: "execute_tool",
        name: "read_news",
        start: +start + 80,
        end: +start + 120,
      },
      {
        operation: "chat",
        name: "private-model-data",
        start: +start + 120,
        end: +start + 240,
        error: "timeout",
      },
    ] satisfies AgentStep[],
  },
};

type Span = {
  name: string;
  kind: number;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  status: { code: number };
  attributes: {
    key: string;
    value: { intValue?: string; stringValue?: string };
  }[];
};

function keys(span: Span) {
  return Object.fromEntries(
    span.attributes.map(({ key, value }) => [
      key,
      value.stringValue ?? Number(value.intValue),
    ]),
  );
}

async function exportedSpans(source: Parameters<typeof recordAgentRun>[0]) {
  const waits: Promise<unknown>[] = [];
  let payload:
    | { resourceSpans: { scopeSpans: { spans: Span[] }[] }[] }
    | undefined;
  await runWithCloudflareRuntimeEnv(
    {
      LOG_LEVEL: "error",
      OTLP: {
        async ingest(request: Record<string, unknown>) {
          payload = request as typeof payload;
          return new Response(null, { status: 202 });
        },
      },
    },
    () => recordAgentRun(source),
    { waitUntil: (task: Promise<unknown>) => waits.push(task) },
  );
  await Promise.all(waits);
  assert.ok(payload);
  return payload.resourceSpans[0].scopeSpans[0].spans;
}

test("export a metadata-only Agent trace with linked model and tool spans", async () => {
  const waits: Promise<unknown>[] = [];
  const { promise, resolve } = Promise.withResolvers<Response>();
  const requests: object[] = [];
  const source = { ...run, userId: "private account", prompt: "private text" };
  const result = await runWithCloudflareRuntimeEnv(
    {
      LOG_LEVEL: "error",
      OTLP: {
        ingest(payload: object) {
          requests.push(payload);
          return promise;
        },
      },
    },
    () => {
      recordAgentRun(source);
      return "ready";
    },
    { waitUntil: (task: Promise<unknown>) => waits.push(task) },
  );
  resolve(new Response(null, { status: 202 }));
  await Promise.all(waits);
  assert.equal(result, "ready");
  assert.equal(requests.length, 1);
  const payload = requests[0] as {
    resourceSpans: { scopeSpans: { spans: Span[] }[] }[];
  };
  const spans = payload.resourceSpans[0].scopeSpans[0].spans;
  const [root, model, tool, failed] = spans;
  assert.deepEqual(
    spans.map((span) => [span.name, span.kind, span.status.code]),
    [
      ["invoke_agent life-ustc", 1, 2],
      ["chat deepseek-flash", 3, 1],
      ["execute_tool read_news", 1, 1],
      ["chat unknown", 3, 2],
    ],
  );
  assert.equal(root.parentSpanId, undefined);
  assert.equal(root.startTimeUnixNano, `${+start}000000`);
  assert.equal(root.endTimeUnixNano, `${+start + 240}000000`);
  assert.equal(model.endTimeUnixNano, `${+start + 80}000000`);
  assert.equal(tool.startTimeUnixNano, model.endTimeUnixNano);
  assert.equal(failed.endTimeUnixNano, root.endTimeUnixNano);
  const expectedTraceId = run.id.replaceAll("-", "");
  for (const span of spans.slice(1)) {
    assert.match(span.spanId, /^[0-9a-f]{16}$/u);
    assert.equal(span.traceId, expectedTraceId);
    assert.equal(span.parentSpanId, root.spanId);
    assert.equal(keys(span)["gen_ai.conversation.id"], run.id);
  }
  assert.equal(new Set(spans.map((span) => span.spanId)).size, 4);
  assert.equal(keys(root)["gen_ai.operation.name"], "invoke_agent");
  assert.equal(keys(root)["life_ustc.agent.purpose"], "web");
  assert.equal(keys(root)["error.type"], "timeout");
  assert.equal(keys(model)["gen_ai.operation.name"], "chat");
  assert.equal(keys(model)["gen_ai.provider.name"], "deepseek");
  assert.equal(keys(model)["gen_ai.usage.input_tokens"], 200);
  assert.equal(keys(model)["gen_ai.usage.cache_read.input_tokens"], 80);
  assert.equal(keys(model)["gen_ai.usage.output_tokens"], 48);
  assert.equal(keys(tool)["gen_ai.operation.name"], "execute_tool");
  assert.equal(keys(tool)["gen_ai.tool.name"], "read_news");
  assert.equal(keys(failed)["error.type"], "timeout");
  assert.doesNotMatch(
    JSON.stringify(payload),
    /private|input\.messages|output\.messages|tool\.call\.arguments|tool\.call\.result/u,
  );
});

const article = {
  id: "notice-id",
  revisionId: "revision-id",
  captureContent: true,
};
const args = { keyword: "新年音乐会" };
const events = [{ youngId: "concert-id", name: "2027 新年音乐会" }];
const call = {
  id: "call_music",
  type: "function",
  function: { name: "search_events", arguments: JSON.stringify(args) },
};
const tools = [
  {
    type: "function",
    function: {
      name: "search_events",
      description: "查找活动",
      parameters: {
        type: "object",
        properties: { keyword: { type: "string" } },
      },
    },
  },
  {
    type: "function",
    function: { name: "my_calendar", description: "Private tool" },
  },
];
const messages = [
  { role: "system", content: "仅使用公开资料", authorization: "secret token" },
  {
    role: "user",
    content: [
      { type: "text", text: "2027 新年音乐会将举办。" },
      {
        type: "image_url",
        image_url: { url: "data:image/png;base64,poster-data" },
      },
    ],
  },
];
const firstReply = { content: null, tool_calls: [call] };
const finalReply = { content: '{"summary":"找到音乐会。"}' };
const articleRun = {
  ...run,
  purpose: "channel",
  status: "complete" as const,
  problem: undefined,
  meter: {
    ...run.meter,
    publicArticle: article,
    steps: [
      {
        operation: "chat",
        name: "deepseek-flash",
        start: +start,
        end: +start + 80,
        gatewayLogId: "gateway-log-id",
        chat: {
          request: JSON.stringify({ messages, tools, api_key: "secret token" }),
          message: firstReply,
          finishReason: "tool_calls",
        },
      },
      {
        operation: "execute_tool",
        name: "search_events",
        start: +start + 80,
        end: +start + 120,
        tool: {
          id: call.id,
          arguments: JSON.stringify(args),
          result: JSON.stringify(events),
        },
      },
      {
        operation: "chat",
        name: "deepseek-flash",
        start: +start + 120,
        end: +start + 240,
        chat: {
          request: JSON.stringify({
            messages: [
              ...messages,
              { role: "assistant", ...firstReply },
              {
                role: "tool",
                tool_call_id: call.id,
                content: JSON.stringify(events),
              },
            ],
          }),
          message: finalReply,
          finishReason: "stop",
        },
      },
    ] satisfies AgentStep[],
  },
};

test("export a public article replay with matching model, tool and gateway IDs", async () => {
  const spans = await exportedSpans(articleRun);
  const [root, first, lookup, last] = spans.map(keys);
  const sentToolCall = {
    type: "tool_call",
    id: call.id,
    name: "search_events",
    arguments: args,
  };
  assert.equal(root["life_ustc.publication.id"], article.id);
  assert.equal(root["life_ustc.publication.revision_id"], article.revisionId);
  assert.equal(first["cloudflare.ai_gateway.log.id"], "gateway-log-id");
  assert.deepEqual(JSON.parse(String(first["gen_ai.system_instructions"])), [
    { type: "text", content: "仅使用公开资料" },
  ]);
  assert.deepEqual(JSON.parse(String(first["gen_ai.input.messages"])), [
    {
      role: "user",
      parts: [{ type: "text", content: "2027 新年音乐会将举办。" }],
    },
  ]);
  assert.deepEqual(JSON.parse(String(first["gen_ai.tool.definitions"])), [
    { type: "function", ...tools[0].function },
  ]);
  assert.deepEqual(JSON.parse(String(first["gen_ai.output.messages"])), [
    { role: "assistant", parts: [sentToolCall], finish_reason: "tool_call" },
  ]);
  assert.equal(lookup["gen_ai.tool.call.id"], call.id);
  assert.deepEqual(
    JSON.parse(String(lookup["gen_ai.tool.call.arguments"])),
    args,
  );
  assert.deepEqual(
    JSON.parse(String(lookup["gen_ai.tool.call.result"])),
    events,
  );
  assert.deepEqual(JSON.parse(String(last["gen_ai.input.messages"])).slice(1), [
    { role: "assistant", parts: [sentToolCall] },
    {
      role: "tool",
      parts: [{ type: "tool_call_response", id: call.id, response: events }],
    },
  ]);
  assert.deepEqual(JSON.parse(String(last["gen_ai.output.messages"])), [
    {
      role: "assistant",
      parts: [{ type: "text", content: finalReply.content }],
      finish_reason: "stop",
    },
  ]);
  assert.doesNotMatch(
    JSON.stringify(spans),
    /poster-data|secret token|Private tool/u,
  );
});

test("the structured article submission stays visible in the final model output", async () => {
  const final = articleRun.meter.steps[2];
  const content = { intent: "announcement", summary: "音乐会" };
  const invocation = {
    id: "submit_1",
    function: { name: "submit_analysis", arguments: JSON.stringify(content) },
  };
  const spans = await exportedSpans({
    ...articleRun,
    meter: {
      ...articleRun.meter,
      steps: [
        {
          ...final,
          chat: {
            request: JSON.stringify({ messages: [] }),
            finishReason: "tool_calls",
            message: { content: null, tool_calls: [invocation] },
          },
        },
      ],
    },
  });
  const [output] = JSON.parse(String(keys(spans[1])["gen_ai.output.messages"]));
  assert.deepEqual(output.parts[0].arguments, content);
  assert.equal(output.parts[0].name, "submit_analysis");
});

test("only opted-in public article runs export Activity content", async () => {
  for (const source of [
    { ...articleRun, purpose: "web" },
    { ...articleRun, meter: { ...articleRun.meter, publicArticle: undefined } },
    {
      ...articleRun,
      meter: {
        ...articleRun.meter,
        publicArticle: { ...article, captureContent: false },
      },
    },
  ]) {
    const spans = await exportedSpans(source);
    assert.equal(
      keys(spans[1])["cloudflare.ai_gateway.log.id"],
      "gateway-log-id",
    );
    assert.doesNotMatch(
      JSON.stringify(spans),
      /音乐会|input\.messages|output\.messages|system_instructions|tool\.definitions|tool\.call/u,
    );
  }
});

test("keep a large public article trace within the Activity attribute byte limit", async () => {
  const step = articleRun.meter.steps[0];
  const content = "中文内容".repeat(4_000);
  const spans = await exportedSpans({
    ...articleRun,
    meter: {
      ...articleRun.meter,
      steps: [
        {
          ...step,
          chat: {
            request: JSON.stringify({
              messages: [
                { role: "user", content },
                { role: "assistant", ...firstReply },
                {
                  role: "tool",
                  tool_call_id: call.id,
                  content: JSON.stringify([{ name: "活动".repeat(6_000) }]),
                },
                { role: "user", content: "核对活动" },
              ],
            }),
          },
        },
      ],
    },
  });
  const attributes = keys(spans[1]);
  const raw = String(attributes["gen_ai.input.messages"]);
  assert.ok(new TextEncoder().encode(raw).length <= 28 * 1024);
  assert.equal(attributes["cloudflare.agents.input.messages.omitted_count"], 2);
  const input = JSON.parse(raw);
  assert.match(input[0].parts[0].content, /^中文内容.*text truncated\]$/u);
  assert.equal(input[1].parts[0].content, "核对活动");
});

test("skip tracing without the binding and absorb ingest failure without retrying", async () => {
  const waits: Promise<unknown>[] = [];
  const context = { waitUntil: (task: Promise<unknown>) => waits.push(task) };
  const delivery = () => recordAgentRun(run);
  await runWithCloudflareRuntimeEnv({ LOG_LEVEL: "error" }, delivery, context);
  assert.equal(waits.length, 0);
  let sent = 0;
  const env = {
    LOG_LEVEL: "error",
    OTLP: {
      async ingest() {
        sent++;
        throw new Error("private provider response");
      },
    },
  };
  await runWithCloudflareRuntimeEnv(env, delivery);
  assert.equal(sent, 0);
  await runWithCloudflareRuntimeEnv(env, delivery, context);
  await Promise.all(waits);
  assert.equal(sent, 1);
});
