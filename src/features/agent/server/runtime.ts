import * as z from "zod";
import { readBodyWithinLimit } from "@/lib/api/route-body-limit";
import { analysisProblem } from "./analysis-problem";
import { requestCompletion, strictParameters } from "./deepseek";
import {
  type AgentMeter,
  type AgentStep,
  createMeter,
  measureTool,
} from "./meter";
import type { Poster } from "./posters";

const call = z.object({
  id: z.string().min(1),
  type: z.literal("function"),
  function: z.object({ name: z.string(), arguments: z.string() }),
});
const response = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.enum(["stop", "tool_calls"]),
        message: z.object({
          content: z.string().nullable(),
          tool_calls: z.array(call).optional(),
        }),
      }),
    )
    .min(1),
  usage: z.object({
    prompt_tokens: z.int().nonnegative(),
    prompt_cache_hit_tokens: z.int().nonnegative().optional(),
    completion_tokens: z.int().nonnegative(),
  }),
});
export type Tool = {
  description: string;
  parameters: z.ZodObject;
  execute: (input: unknown) => Promise<unknown>;
};
type StructuredOutput = Pick<Tool, "description" | "parameters"> & {
  name: string;
  missingLookup?: (value: unknown, tools: string[]) => string | undefined;
};
export function tool<T extends z.ZodObject>(
  description: string,
  parameters: T,
  execute: (input: z.output<T>) => Promise<unknown>,
): Tool {
  return {
    description,
    parameters,
    execute: (input) => execute(parameters.parse(input)),
  };
}
export async function runAgent(options: {
  output?: StructuredOutput;
  system: string;
  input: string;
  tools: Map<string, Tool>;
  key: string;
  signal: AbortSignal;
  meter?: AgentMeter;
  posters?: Poster[];
  toolLimit?: 3 | 6;
  history?: { role: "user" | "assistant"; content: string }[];
  guard?: () => Promise<void>;
  transport?: typeof fetch;
}) {
  const { tools, signal } = options;
  const toolLimit = options.toolLimit ?? 3;
  const posters = options.posters ?? [];
  const bytes = posters.reduce((n, p) => n + p.url.length, 0);
  if (bytes > 7 * 1024 * 1024 || posters.length > 8) throw Error("image limit");
  const content = posters.length
    ? [
        { type: "text", text: options.input },
        ...posters.flatMap((p) => [
          { type: "text", text: `海报 imageId ${p.id}` },
          { type: "image_url", image_url: { url: p.url } },
        ]),
      ]
    : options.input;
  const messages: unknown[] = [
    { role: "system", content: options.system },
    ...(options.history ?? []),
    { role: "user", content },
  ];
  const meter = options.meter ?? createMeter();
  const turn = await runSteps({
    ...options,
    messages,
    meter,
    toolLimit,
    tools,
    signal,
    contextLimit: 48000 + bytes,
  });
  if (turn.kind !== "reply") throw Error("unexpected channel request");
  const { model, trace, usage } = meter;
  return { value: JSON.parse(turn.content) as unknown, model, trace, usage };
}

// Keep model transport, evidence reads, usage, and the loop bound common to
// publication jobs, Web conversations and the channel bridge. Handoffs are
// declarations only. This module cannot execute any host operation.
export async function runSteps(options: {
  output?: StructuredOutput;
  tools: Map<string, Tool>;
  host?: ReadonlyMap<string, Pick<Tool, "description" | "parameters">>;
  messages: unknown[];
  key: string;
  signal: AbortSignal;
  meter: AgentMeter;
  toolLimit: 3 | 6;
  contextLimit: number;
  guard?: () => Promise<void>;
  transport?: typeof fetch;
  recoverFiles?: (diagnostic: string) => unknown[] | undefined;
}) {
  const { tools, signal, meter, toolLimit, host } = options;
  const { model, trace, usage, steps } = meter;
  const capture = steps && meter.publicArticle?.captureContent;
  let messages = options.messages;
  const definitions = new Map<string, Pick<Tool, "description" | "parameters">>(
    tools,
  );
  for (const [name, def] of host ?? []) {
    if (definitions.has(name)) throw Error("ambiguous tool");
    definitions.set(name, def);
  }
  const submit = options.output && {
    type: "function",
    function: {
      name: options.output.name,
      description: options.output.description,
      strict: true,
      parameters: strictParameters(options.output.parameters),
    },
  };
  const lookups = Array.from(definitions, ([name, t]) => ({
    type: "function",
    function: {
      name,
      description: t.description,
      strict: submit ? true : undefined,
      parameters: submit
        ? strictParameters(t.parameters)
        : z.toJSONSchema(t.parameters),
    },
  }));
  const available = submit ? [submit, ...lookups] : lookups;
  const terminal = submit ? [submit] : undefined;
  let requiredLookup: (typeof lookups)[number] | undefined;
  for (let round = 0; round < 4; round++) {
    signal.throwIfAborted();
    const final =
      definitions.size === 0 || trace.length >= toolLimit || round === 3;
    const body = JSON.stringify({
      model,
      messages:
        final && definitions.size > 0 && !submit
          ? [
              ...messages,
              {
                role: "user",
                content:
                  "检索已结束。仅根据已获取的证据按指定 schema 输出最终 JSON。不要再调用工具。",
              },
            ]
          : messages,
      response_format:
        !submit && (final || host) ? { type: "json_object" } : undefined,
      temperature: 0,
      max_tokens: host ? 4096 : 3200,
      thinking: { type: "disabled" },
      tools: requiredLookup ? [requiredLookup] : final ? terminal : available,
      tool_choice: submit ? "required" : undefined,
    });
    if (body.length > options.contextLimit) throw Error("context limit");
    await options.guard?.();
    signal.throwIfAborted();
    const requestStart = steps ? Date.now() : 0;
    let requestError: string | undefined;
    let requestUsage: AgentMeter["usage"] | undefined;
    const chat: AgentStep["chat"] = capture ? { request: body } : undefined;
    let gatewayLogId: string | null = null;
    let result: z.infer<typeof response>;
    try {
      const res = await requestCompletion(options, body, round);
      if (meter.publicArticle) gatewayLogId = res.headers.get("cf-aig-log-id");
      if (
        !res.ok &&
        !(res.status === 400 && round === 0 && options.recoverFiles)
      )
        throw Error("provider failure");
      const payload = new TextDecoder().decode(
        await readBodyWithinLimit(
          {
            body: res.body,
            headers: res.headers,
            signal,
          },
          res.ok ? 512 * 1024 : 16384,
        ),
      );
      if (!res.ok) {
        requestError = "provider";
        const replacement = options.recoverFiles?.(payload);
        if (!replacement) throw Error("provider failure");
        messages = replacement;
        continue;
      }
      result = response.parse(JSON.parse(payload));
      if (chat) {
        chat.message = result.choices[0].message;
        chat.finishReason = result.choices[0].finish_reason;
      }
      requestUsage = {
        input: result.usage.prompt_tokens,
        cached: result.usage.prompt_cache_hit_tokens ?? 0,
        output: result.usage.completion_tokens,
      };
      usage.input += requestUsage.input;
      usage.cached += requestUsage.cached;
      usage.output += requestUsage.output;
    } catch (error) {
      if (steps) requestError = analysisProblem(error);
      throw error;
    } finally {
      steps?.push({
        operation: "chat",
        name: model,
        start: requestStart,
        end: Math.max(requestStart, Date.now()),
        ...(requestUsage && { usage: requestUsage }),
        ...(requestError && { error: requestError }),
        ...(gatewayLogId && { gatewayLogId }),
        ...(chat && { chat }),
      });
    }
    const { message, finish_reason } = result.choices[0];
    const calls = message.tool_calls ?? [];
    if (requiredLookup) {
      const expected = requiredLookup.function.name;
      if (!calls.length || calls.some((c) => c.function.name !== expected))
        throw Error("missing lookup");
      requiredLookup = undefined;
    }
    // A structured submission ends the run without executing another tool.
    if (
      submit &&
      (!calls.length ||
        calls.some((c) => c.function.name === submit.function.name))
    ) {
      if (finish_reason !== "tool_calls" || calls.length !== 1)
        throw Error("invalid submission");
      // Keep a missing read and the corrected submission inside this run's
      // original limits. The final verifier still requires the actual receipt.
      if (!final && round < 2 && options.output?.missingLookup) {
        const missing = options.output.missingLookup(
          JSON.parse(calls[0].function.arguments),
          trace,
        );
        requiredLookup = lookups.find((t) => t.function.name === missing);
        if (requiredLookup) {
          messages.push(
            { role: "assistant", ...message },
            {
              role: "tool",
              tool_call_id: calls[0].id,
              content: JSON.stringify({
                error: "missing_lookup",
                required_tool: missing,
              }),
            },
          );
          continue;
        }
      }
      return {
        kind: "reply" as const,
        content: calls[0].function.arguments,
        requests: round + 1,
      };
    }
    if (
      !submit &&
      finish_reason === "stop" &&
      !calls.length &&
      message.content
    ) {
      return {
        kind: "reply" as const,
        content: message.content,
        requests: round + 1,
      };
    }
    if (
      !calls.length ||
      finish_reason !== "tool_calls" ||
      final ||
      calls.length > toolLimit ||
      (toolLimit === 3 && calls.length + trace.length > toolLimit)
    )
      throw Error("invalid tool budget");
    if (new Set(calls.map((c) => c.id)).size !== calls.length)
      throw Error("duplicate tool call");
    if (calls.some((c) => !definitions.has(c.function.name)))
      throw Error("unavailable tool");
    if (host && calls.every((c) => host.has(c.function.name))) {
      if (calls.length + trace.length > toolLimit)
        throw Error("invalid tool budget");
      return { kind: "handoff" as const, calls, requests: round + 1 };
    }
    messages.push({ role: "assistant", ...message });
    for (const c of calls) {
      signal.throwIfAborted();
      const t = tools.get(c.function.name);
      if (!t) {
        // Do not mix execution on two hosts within one parallel batch. Finish
        // the public reads first and let the model reconsider the handoff.
        messages.push({
          role: "tool",
          tool_call_id: c.id,
          content: '{"status":"deferred","retry_after_reads":true}',
        });
        continue;
      }
      // A Web query can ask for several parallel reads. Return a receipt for
      // excess requests without executing them so the model can still answer.
      if (trace.length >= toolLimit) {
        messages.push({
          role: "tool",
          tool_call_id: c.id,
          content: '{"error":"tool_limit"}',
        });
        continue;
      }
      const detail: AgentStep["tool"] = capture
        ? { id: c.id, arguments: c.function.arguments }
        : undefined;
      await measureTool(
        meter,
        c.function.name,
        async () => {
          const content = JSON.stringify(
            await t.execute(JSON.parse(c.function.arguments)),
          );
          if (content.length > 7000) throw Error("result limit");
          if (detail) detail.result = content;
          messages.push({ role: "tool", tool_call_id: c.id, content });
        },
        detail,
      );
    }
  }
  throw Error("step limit");
}
