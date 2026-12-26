import * as z from "zod";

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
  transport?: typeof fetch;
}) {
  const { tools, signal } = options;
  const messages: unknown[] = [
    { role: "system", content: options.system },
    { role: "user", content: options.input },
  ];
  const trace: string[] = [];
  const usage = { input: 0, output: 0 };
  const model = "deepseek-flash";
  for (let round = 0; round < 4; round++) {
    signal.throwIfAborted();
    const body = JSON.stringify({
      model,
      messages,
      temperature: 0,
      max_tokens: 1600,
      thinking: { type: "disabled" },
      tools:
        trace.length >= 3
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
    if (body.length > 48000) throw Error("context limit");
    const res = await (options.transport ?? fetch)(
      "https://api.deepseek.com/chat/completions",
      {
        method: "POST",
        redirect: "error",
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
      calls.length + trace.length > 3
    )
      throw Error("invalid tool budget");
    messages.push({ role: "assistant", ...message });
    for (const c of calls) {
      signal.throwIfAborted();
      const t = tools.get(c.function.name);
      if (!t) throw Error("unavailable tool");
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
