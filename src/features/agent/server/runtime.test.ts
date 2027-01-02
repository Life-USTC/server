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

const structuredOutput = {
  name: "submit",
  description: "Submit verified results",
  parameters: z.strictObject({ source: z.string() }),
};

function functionReply(name: string, args: string) {
  const c = call(name);
  return Response.json({
    choices: [
      {
        finish_reason: "tool_calls",
        message: {
          content: null,
          tool_calls: [{ ...c, function: { ...c.function, arguments: args } }],
        },
      },
    ],
    usage: { prompt_tokens: 20, completion_tokens: 8 },
  });
}

test("repair invalid structured lookup parameters before executing a read", async () => {
  const meter = createMeter();
  meter.steps = [];
  const invalid = "cannot parse this date";
  const responses = transport(
    functionReply("search", JSON.stringify({ date: invalid })),
    functionReply("search", '{"date":"2027-01-02"}'),
    functionReply("submit", '{"source":"p1"}'),
  );
  let reads = 0;
  let requests = 0;
  const result = await runAgent({
    ...defaults,
    input: "notice",
    system: "instructions",
    meter,
    output: {
      ...structuredOutput,
      validate(value, trace) {
        assert.deepEqual(value, { source: "p1" });
        assert.deepEqual(trace, ["search"]);
      },
    },
    tools: new Map([
      [
        "search",
        tool("Search", z.strictObject({ date: z.iso.date() }), async (args) => {
          reads++;
          assert.equal(args.date, "2027-01-02");
          return { source: "p1" };
        }),
      ],
    ]),
    transport: (async (url, init) => {
      if (++requests === 2) {
        const body = JSON.parse(String(init?.body));
        assert.match(body.messages.at(-1).content, /search.*date/u);
        assert.equal(JSON.stringify(body.messages).includes(invalid), false);
        assert.equal(body.tool_choice, "required");
      }
      return responses(url, init);
    }) as typeof fetch,
  });
  assert.deepEqual(result.value, { source: "p1" });
  assert.equal(reads, 1);
  assert.equal(requests, 3);
  assert.deepEqual(
    meter.steps.map(({ operation, error }) => [operation, error]),
    [
      ["chat", "tool_arguments"],
      ["chat", undefined],
      ["execute_tool", undefined],
      ["chat", undefined],
    ],
  );
});

test("structured submission correction revalidates evidence within the same run", async () => {
  const meter = createMeter();
  meter.steps = [];
  const responses = transport(
    functionReply("submit", '{"source":"unsupported fragment"}'),
    functionReply("submit", '{"source":"verbatim fragment"}'),
  );
  let requests = 0;
  let checks = 0;
  const result = await runAgent({
    ...defaults,
    input: "verbatim fragment",
    system: "instructions",
    meter,
    output: {
      ...structuredOutput,
      validate(value) {
        checks++;
        if (
          structuredOutput.parameters.parse(value).source !==
          "verbatim fragment"
        )
          throw Error("unverified evidence");
      },
    },
    tools: new Map(),
    transport: (async (url, init) => {
      if (++requests === 2) {
        const body = JSON.parse(String(init?.body));
        assert.match(body.messages.at(-1).content, /逐字引用原文/u);
        assert.equal(
          JSON.stringify(body.messages).includes("unsupported fragment"),
          false,
        );
        assert.equal(body.tools[0].function.strict, true);
      }
      return responses(url, init);
    }) as typeof fetch,
  });
  assert.deepEqual(result.value, { source: "verbatim fragment" });
  assert.equal(checks, 2);
  assert.equal(requests, 2);
  assert.deepEqual(
    meter.steps.map(({ error }) => error),
    ["unverified_evidence", undefined],
  );
});

test("a rejected lookup spends the shared correction without becoming evidence", async () => {
  const meter = createMeter();
  meter.steps = [];
  await assert.rejects(
    runAgent({
      ...defaults,
      input: "notice",
      system: "instructions",
      meter,
      output: {
        ...structuredOutput,
        validate(_, trace) {
          assert.deepEqual(trace, []);
          throw Error("Invalid campus interval");
        },
      },
      tools: new Map([
        [
          "search",
          tool("Search", inputs, async () => {
            throw Error("empty query");
          }),
        ],
      ]),
      transport: transport(
        functionReply("search", '{"query":""}'),
        functionReply("submit", '{"source":"wrong"}'),
      ),
    }),
    /Invalid campus interval/u,
  );
  assert.deepEqual(
    meter.steps.map(({ operation, error }) => [operation, error]),
    [
      ["chat", undefined],
      ["execute_tool", "tool_arguments"],
      ["chat", "invalid_schedule"],
    ],
  );
});
