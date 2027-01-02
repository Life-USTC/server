import { z } from "zod";
import type { Channel, ChannelRun } from "./qq-channel";
import { InvalidEnvelope } from "./qq-channel";
import { providerFile } from "./qq-media";

const publicTools = [
  "run_bot_command",
  "search_bot_commands",
  "get_current_time",
] as const;
const hostName = z.enum([
  ...publicTools,
  "search_campus_tools",
  "call_campus_tool",
  "lookup_typst_docs",
  "render_typst",
  "inspect_image",
]);
type HostName = z.infer<typeof hostName>;
const common = new Set<HostName>(publicTools);
const identifier = z.string().regex(/^[a-zA-Z0-9_.:-]{1,160}$/);
const historicalCall = z.strictObject({
  id: identifier,
  type: z.literal("function"),
  function: z.strictObject({
    name: identifier,
    arguments: z.string().max(32768),
  }),
});
const text = z.string().max(500000);
const block = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("text"), text }),
  z.strictObject({
    type: z.literal("file"),
    token: z.string().min(1).max(256),
    text: text.min(1),
  }),
  z.strictObject({
    type: z.literal("image_url"),
    image_url: z.strictObject({
      url: z
        .string()
        .max(14 * 1024 * 1024)
        .regex(/^data:image\/(?:png|jpeg|gif|webp);base64,[a-zA-Z0-9+/]+=*$/),
    }),
  }),
]);
const message = z.discriminatedUnion("role", [
  z.strictObject({
    role: z.literal("user"),
    content: z.union([text.min(1), z.array(block).min(1).max(160)]),
  }),
  z.strictObject({
    role: z.literal("assistant"),
    content: text,
    tool_calls: z.array(historicalCall).min(1).max(32).optional(),
  }),
  z.strictObject({
    role: z.literal("tool"),
    tool_call_id: identifier,
    content: text,
  }),
]);
export const envelope = z.strictObject({
  mode: z.enum(["chat", "compact", "inspect"]),
  messages: z.array(message).min(1).max(2048),
  tools: z.array(hostName).max(hostName.options.length),
  manual: z.string().max(30000).optional(),
});
export type Envelope = z.infer<typeof envelope>;

// Retain complete assistant/tool exchanges for resuming an interrupted job.
// History may name a retired tool. It can never add one to the current list.
export function validateEnvelope(raw: unknown, { scope }: Channel): Envelope {
  const e = envelope.parse(raw);
  const tools = new Set(e.tools);
  if (
    tools.size !== e.tools.length ||
    (e.manual && !tools.has("run_bot_command")) ||
    (scope === "shared" && e.tools.some((name) => !common.has(name))) ||
    (e.mode !== "chat" && (e.tools.length || e.manual))
  )
    throw new InvalidEnvelope();
  const pending = new Set<string>();
  let images = 0,
    files = 0,
    chars = 0;
  for (const m of e.messages) {
    if (m.role === "tool") {
      if (!pending.delete(m.tool_call_id)) throw new InvalidEnvelope();
      chars += m.content.length;
      continue;
    }
    if (pending.size) throw new InvalidEnvelope();
    if (m.role === "assistant") {
      for (const call of m.tool_calls ?? []) {
        if (
          pending.has(call.id) ||
          (scope === "shared" &&
            !publicTools.some((name) => name === call.function.name))
        )
          throw new InvalidEnvelope();
        pending.add(call.id);
        chars += call.function.arguments.length;
      }
    }
    if (typeof m.content === "string") {
      chars += m.content.length;
      continue;
    }
    for (const part of m.content) {
      if (part.type === "image_url") images++;
      else {
        if (part.type === "file") files++;
        chars += part.text.length;
      }
    }
  }
  const last = e.messages.at(-1);
  if (
    pending.size ||
    !last ||
    last.role === "assistant" ||
    images > 16 ||
    files > 20 ||
    chars > 550000
  )
    throw new InvalidEnvelope();
  if (
    e.mode === "inspect" &&
    (scope !== "direct" ||
      e.messages.length !== 1 ||
      last.role !== "user" ||
      images !== 1 ||
      files ||
      chars > 2000)
  )
    throw new InvalidEnvelope();
  return e;
}

export function providerMessages(
  input: Envelope,
  run: ChannelRun,
  missing = new Set<string>(),
  currentSource?: unknown,
) {
  const messages: unknown[] = [];
  const question = input.messages.findLast((m) => m.role === "user");
  for (const [index, m] of input.messages.entries()) {
    if (m.role === "assistant" && !m.tool_calls) {
      // Mirror the model's JSON answer format in history. A separate
      // assistant timestamp or the channel's plain text presentation would
      // otherwise prime the model to repeat those formats on a follow-up.
      if (m.content.startsWith("<assistant_message_metadata>")) continue;
      const after = input.messages[index + 1];
      const at =
        after?.role === "assistant"
          ? after.content.match(
              /^<assistant_message_metadata>.*?"occurred_at":"([0-9T:+.-]+)"/,
            )?.[1]
          : undefined;
      const sources: string[] = [];
      const answer = m.content.replace(
        /^https:\/\/[^\s/]+\/(?:news|notices|activities|catalog\/young-events)\/([a-zA-Z0-9_-]{1,160})$/gm,
        (_, id: string) => {
          sources.push(id);
          return "";
        },
      );
      messages.push({
        role: m.role,
        content: JSON.stringify({ answer: answer.trimEnd(), sources, at }),
      });
      continue;
    }
    if (m.role !== "user") {
      messages.push(m);
      continue;
    }
    const parts =
      typeof m.content === "string"
        ? [{ type: "text" as const, text: m.content }]
        : m.content;
    const content = parts.map((p) => {
      if (p.type !== "file") return p;
      const id = providerFile(p.token, run);
      return id && !missing.has(id)
        ? { type: "file", file_id: id }
        : { type: "text", text: p.text };
    });
    if (currentSource && m === question)
      content.unshift({
        type: "text",
        text: `${JSON.stringify({ currentSource })}\n`,
      });
    messages.push({ role: "user", content });
  }
  return messages;
}

const query = z.strictObject({ query: z.string().trim().min(1).max(500) });
const stringList = z.array(z.string().max(500)).max(12);
const command = z.strictObject({
  command: z
    .string()
    .trim()
    .min(1)
    .max(4096)
    .regex(/^[^\r\n\0]+$/),
});
const composition = z.strictObject({
  blocks: z
    .array(
      z.strictObject({
        kind: z.enum([
          "formula",
          "heading",
          "metric",
          "note",
          "table",
          "flow",
          "timeline",
          "bars",
        ]),
        text: z.string().max(4000).optional(),
        header: stringList.optional(),
        rows: z.array(stringList).max(12).optional(),
      }),
    )
    .min(1)
    .max(6),
});
// The host advertises capability names. The Worker owns their schemas and
// selects only the subset offered on this conversation surface.
const hosts = {
  search_bot_commands: {
    description:
      "Search Bot commands by concrete intent for examples and supported arguments.",
    parameters: query,
  },
  run_bot_command: {
    description:
      "Request one Bot command. Only the channel can authorize, confirm or run it.",
    parameters: command,
  },
  get_current_time: {
    description: "Get the current time in Asia/Shanghai.",
    parameters: z.strictObject({}),
  },
  search_campus_tools: {
    description:
      "Discover other campus capabilities, their exact input schemas and effects. Use a short intent.",
    parameters: query,
  },
  call_campus_tool: {
    description:
      "Request a discovered campus capability by its exact name and schema. Login and confirmation belong to the channel.",
    parameters: z.strictObject({
      name: identifier,
      arguments: z.record(z.string(), z.unknown()).optional(),
    }),
  },
  lookup_typst_docs: {
    description:
      "Look up Typst math, matrix, calculus, diagrams or layout examples.",
    parameters: z.strictObject({ topic: z.string().min(1).max(64) }),
  },
  render_typst: {
    description:
      "Render an unsent PNG. Use text for headings, notes and formulas. Use header and rows for tables, rows of two strings for flows, timelines or bars.",
    parameters: composition,
  },
  inspect_image: {
    description: "Review a draft image from this turn. Does not send it.",
    parameters: z.strictObject({
      image_id: identifier,
      expected: z.string().min(1).max(1200),
    }),
  },
} satisfies Record<HostName, { description: string; parameters: z.ZodObject }>;

export function channelTools(input: Envelope) {
  return new Map(
    input.tools.map((name) => [
      name,
      {
        ...hosts[name],
        description:
          hosts[name].description +
          (name === "run_bot_command" && input.manual
            ? `\n${input.manual}`
            : ""),
      },
    ]),
  );
}

export function hostCall(
  call: z.infer<typeof historicalCall>,
  input: Envelope,
) {
  const name = hostName.parse(call.function.name);
  if (!input.tools.includes(name)) throw new InvalidEnvelope();
  const args = hosts[name].parameters.parse(
    JSON.parse(call.function.arguments),
  );
  const encoded = JSON.stringify(args);
  if (encoded.length > 32768) throw Error("arguments too long");
  return historicalCall.parse({
    id: call.id,
    type: "function",
    function: { name, arguments: encoded },
  });
}
