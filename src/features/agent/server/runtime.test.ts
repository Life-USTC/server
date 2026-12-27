import assert from "node:assert/strict";
import { test } from "node:test";
import * as z from "zod";
import { type AgentStep, createMeter } from "./meter";
import { runAgent, runSteps, tool } from "./runtime";

const call = (name: string) => ({
  id: name,
  type: "function",
  function: { name, arguments: JSON.stringify({ query: "private query" }) },
});

function reply(...names: string[]) {
  const message = names.length
    ? { content: null, tool_calls: names.map(call) }
    : { content: '{"answer":"private reply"}' };
  return Response.json({
    choices: [{ message, finish_reason: names.length ? "tool_calls" : "stop" }],
    usage: {
      prompt_tokens: 24,
      prompt_cache_hit_tokens: 6,
      completion_tokens: 8,
    },
  });
}

function transport(...replies: Response[]): typeof fetch {
  return (async () => {
    const res = replies.shift();
    assert.ok(res, "unexpected provider request");
    return res;
  }) as typeof fetch;
}

const defaults = { key: "test-key", signal: new AbortController().signal };
const inputs = z.object({ query: z.string() });

test("record each model request and executed tool with no trace content in the reply", async () => {
  const meter = createMeter();
  assert.equal(meter.steps, undefined);
  const steps: AgentStep[] = [];
  meter.steps = steps;
  const result = await runAgent({
    ...defaults,
    system: "private instructions",
    input: "private question",
    tools: new Map([
      [
        "search_news",
        tool("Search news", inputs, async () => ({ text: "private result" })),
      ],
    ]),
    meter,
    transport: transport(reply("search_news"), reply()),
  });

  assert.deepEqual(result, {
    value: { answer: "private reply" },
    model: meter.model,
    trace: ["search_news"],
    usage: { input: 48, cached: 12, output: 16 },
  });
  const usage = { input: 24, cached: 6, output: 8 };
  assert.deepEqual(
    steps.map(({ start, end, ...step }) => {
      assert.ok(start > 0 && end >= start);
      return step;
    }),
    [
      { operation: "chat", name: meter.model, usage },
      { operation: "execute_tool", name: "search_news" },
      { operation: "chat", name: meter.model, usage },
    ],
  );
});

test("report a recovered provider rejection and leave the host handoff untraced", async () => {
  const meter = createMeter();
  meter.steps = [];
  const result = await runSteps({
    ...defaults,
    tools: new Map(),
    host: new Map([
      ["run_bot_command", { description: "Run a command", parameters: inputs }],
    ]),
    messages: [],
    meter,
    contextLimit: 5000,
    toolLimit: 3,
    transport: transport(
      new Response("private provider error", { status: 400 }),
      reply("run_bot_command"),
    ),
    recoverFiles: () => [{ role: "user", content: "retry" }],
  });
  assert.equal(result.kind, "handoff");
  assert.deepEqual(
    meter.steps.map(({ operation, error }) => ({ operation, error })),
    [
      { operation: "chat", error: "provider" },
      { operation: "chat", error: undefined },
    ],
  );
});

test("capture a failed tool attempt with a bounded reason and leave later calls untraced", async () => {
  const meter = createMeter();
  meter.steps = [];
  const failure = new Error("private query failed in storage");
  await assert.rejects(
    runAgent({
      ...defaults,
      system: "instructions",
      input: "question",
      tools: new Map([
        [
          "search_news",
          tool("Search news", inputs, async () => {
            throw failure;
          }),
        ],
        [
          "read_news",
          tool("Read news", inputs, async () => {
            assert.fail("the next tool should not execute after failure");
          }),
        ],
      ]),
      meter,
      transport: transport(reply("search_news", "read_news")),
    }),
    (error) => error === failure,
  );
  assert.deepEqual(
    meter.steps.map(({ name, error }) => ({ name, error })),
    [
      { name: meter.model, error: undefined },
      { name: "search_news", error: "analysis" },
    ],
  );
});
