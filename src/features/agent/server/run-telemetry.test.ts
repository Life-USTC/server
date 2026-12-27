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
  const keys = (span: Span) =>
    Object.fromEntries(
      span.attributes.map(({ key, value }) => [
        key,
        value.stringValue ?? Number(value.intValue),
      ]),
    );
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
