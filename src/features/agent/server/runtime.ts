import * as z from "zod";

import { type AgentMeter, createMeter } from "./meter";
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
  const { model, trace, usage } = options.meter ?? createMeter();
  for (let round = 0; round < 4; round++) {
    signal.throwIfAborted();
    const final = trace.length >= toolLimit || round === 3;
    const body = JSON.stringify({
      model,
      messages: final
        ? [
            ...messages,
            {
              role: "user",
              content:
                "检索已结束。仅根据已获取的证据按指定 schema 输出最终 JSON。不要再调用工具。",
            },
          ]
        : messages,
      response_format: final ? { type: "json_object" } : undefined,
      temperature: 0,
      max_tokens: 3200,
      thinking: { type: "disabled" },
      tools: final
        ? undefined
        : Array.from(tools, ([name, t]) => ({
            type: "function",
            function: {
              name,
              description: t.description,
              parameters: z.toJSONSchema(t.parameters),
            },
          })),
    });
    if (body.length - bytes > 48000) throw Error("context limit");
    await options.guard?.();
    signal.throwIfAborted();
    const res = await (options.transport ?? fetch)(
      "https://api.deepseek.com/chat/completions",
      {
        method: "POST",
        // Workers supports manual mode. A redirect fails the status check below.
        redirect: "manual",
        signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${options.key}`,
        },
        body,
      },
    );
    if (!res.ok) throw Error("provider failure");
    const result = response.parse(await res.json());
    usage.cached += result.usage.prompt_cache_hit_tokens ?? 0;
    usage.input += result.usage.prompt_tokens;
    usage.output += result.usage.completion_tokens;
    const { message, finish_reason } = result.choices[0];
    const calls = message.tool_calls ?? [];
    if (finish_reason === "stop" && !calls.length && message.content) {
      return {
        value: JSON.parse(message.content) as unknown,
        trace,
        usage,
        model,
      };
    }
    if (
      !calls.length ||
      finish_reason !== "tool_calls" ||
      round === 3 ||
      calls.length > toolLimit ||
      (toolLimit === 3 && calls.length + trace.length > toolLimit)
    )
      throw Error("invalid tool budget");
    messages.push({ role: "assistant", ...message });
    for (const c of calls) {
      signal.throwIfAborted();
      const t = tools.get(c.function.name);
      if (!t) throw Error("unavailable tool");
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
      trace.push(c.function.name);
      const content = JSON.stringify(
        await t.execute(JSON.parse(c.function.arguments)),
      );
      if (content.length > 7000) throw Error("result limit");
      messages.push({ role: "tool", tool_call_id: c.id, content });
    }
  }
  throw Error("step limit");
}
