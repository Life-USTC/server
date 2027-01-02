import type { AgentStep } from "./meter";

const publicTools = new Set([
  "search_activities",
  "search_events",
  "search_items",
  "submit_analysis",
]);
const maxAttributeBytes = 28 * 1024;
const encoder = new TextEncoder();

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function entries(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function parse(value: unknown): unknown {
  if (typeof value !== "string") return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export function traceIdentifier(value: unknown) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/u.test(value)
    ? value
    : undefined;
}

function withoutDataUrls(text: string) {
  return text.replace(/\bdata:[^\s,"'<>]*,[^\s"'<>]+/giu, "[data URL omitted]");
}

function boundedJson(value: unknown) {
  const json = JSON.stringify(value, (_, entry: unknown) =>
    typeof entry === "string" ? withoutDataUrls(entry) : entry,
  );
  return json !== undefined && encoder.encode(json).length <= maxAttributeBytes
    ? json
    : undefined;
}

function textPart(value: string) {
  const content = withoutDataUrls(value);
  // Leave space for the surrounding message and the most recent tool replies.
  // Measure the encoded JSON so Unicode and escaped characters count correctly.
  if (encoder.encode(JSON.stringify(content)).length <= 18 * 1024)
    return { type: "text", content } as const;

  const suffix = "… [text truncated]";
  let lower = 0;
  let upper = content.length;
  while (lower < upper) {
    const cut = Math.ceil((lower + upper) / 2);
    const part = content.slice(0, cut) + suffix;
    if (encoder.encode(JSON.stringify(part)).length <= 18 * 1024) lower = cut;
    else upper = cut - 1;
  }
  return { type: "text", content: content.slice(0, lower) + suffix } as const;
}

function textParts(content: unknown) {
  if (typeof content === "string" && content) return [textPart(content)];
  return entries(content).flatMap((value) => {
    const part = record(value);
    return part?.type === "text" && typeof part.text === "string"
      ? [textPart(part.text)]
      : [];
  });
}

function toolCalls(value: unknown) {
  return entries(value).flatMap((entry) => {
    const call = record(entry);
    const id = traceIdentifier(call?.id);
    const fn = record(call?.function);
    const name = fn?.name;
    return id && typeof name === "string" && publicTools.has(name)
      ? [{ type: "tool_call", id, name, arguments: parse(fn?.arguments) }]
      : [];
  });
}

type Message = { role: string; parts: unknown[] };

function boundedInput(messages: Message[]) {
  const full = boundedJson(messages);
  if (full) return { "gen_ai.input.messages": full };

  // Keep the source article, then as much recent context as fits.
  const source = messages.slice(0, 1);
  for (let skipped = 1; skipped < messages.length; skipped++) {
    const input = boundedJson([...source, ...messages.slice(1 + skipped)]);
    if (input)
      return {
        "gen_ai.input.messages": input,
        "cloudflare.agents.input.messages.omitted_count": skipped,
        "cloudflare.agents.input.messages.omitted_index": source.length,
      };
  }
  return {};
}

export function chatContent(step: NonNullable<AgentStep["chat"]>) {
  const request = record(parse(step.request));
  const input: Message[] = [];
  const system = [];
  const callIds = new Set<string>();

  for (const value of entries(request?.messages)) {
    const message = record(value);
    if (!message) continue;
    const { role, content } = message;
    if (role === "system") {
      system.push(...textParts(content));
    } else if (role === "assistant" || role === "user") {
      const calls = role === "assistant" ? toolCalls(message.tool_calls) : [];
      for (const call of calls) callIds.add(call.id);
      const parts = [...textParts(content), ...calls];
      if (parts.length) input.push({ role, parts });
    } else if (role === "tool") {
      const id = traceIdentifier(message.tool_call_id);
      const response = parse(content);
      if (id && callIds.has(id) && response !== undefined)
        input.push({
          role,
          parts: [{ type: "tool_call_response", id, response }],
        });
    }
  }

  const definitions = entries(request?.tools).flatMap((entry) => {
    const fn = record(record(entry)?.function);
    if (!fn || typeof fn.name !== "string" || !publicTools.has(fn.name))
      return [];
    return [
      {
        type: "function",
        name: fn.name,
        description:
          typeof fn.description === "string" ? fn.description : undefined,
        parameters: record(fn.parameters),
      },
    ];
  });

  const output = step.message && [
    ...textParts(step.message.content),
    ...toolCalls(step.message.tool_calls),
  ];
  return {
    ...(input.length ? boundedInput(input) : {}),
    "gen_ai.system_instructions": system.length
      ? boundedJson(system)
      : undefined,
    "gen_ai.tool.definitions": definitions.length
      ? boundedJson(definitions)
      : undefined,
    "gen_ai.output.messages": output?.length
      ? boundedJson([
          {
            role: "assistant",
            parts: output,
            finish_reason:
              step.finishReason === "tool_calls" ? "tool_call" : "stop",
          },
        ])
      : undefined,
  };
}

export function toolContent(
  name: string,
  step: NonNullable<AgentStep["tool"]>,
) {
  const id = traceIdentifier(step.id);
  if (!id || !publicTools.has(name)) return {};
  return {
    "gen_ai.tool.type": "function",
    "gen_ai.tool.call.id": id,
    "gen_ai.tool.call.arguments": boundedJson(parse(step.arguments)),
    "gen_ai.tool.call.result": boundedJson(parse(step.result)),
  };
}
