import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  RouteBodyTooLargeError,
  readBodyWithinLimit,
} from "@/lib/api/route-body-limit";
import { measureTool } from "./meter";
import { type ChannelRun, InvalidEnvelope } from "./qq-channel";

const MiB = 1024 * 1024;
const audio = z.object({
  text: z.string().trim().min(1),
  duration_ms: z.int().positive().max(120000),
});
const document = z.object({
  page_count: z.int().positive().max(1000),
  pages: z
    .array(
      z.object({
        index: z.int().nonnegative(),
        text: z.string(),
        finish_reason: z.literal("stop"),
      }),
    )
    .max(1000),
});
const file = z.object({
  id: z.string().regex(/^file-[a-zA-Z0-9_-]{1,180}$/),
  created_at: z.int().positive(),
  expires_at: z.int().nonnegative().nullish(),
});
type Binding = Pick<ChannelRun, "key" | "lane" | "scope">;

// Only the Worker can convert a reference back to a provider file. Binding it
// to a lane prevents accidental replay after a channel or account switch.
function seal(id: string, input: Binding) {
  return createHmac("sha256", input.key)
    .update(JSON.stringify(["life.qq.file.v1", input.scope, input.lane, id]))
    .digest("base64url");
}
export function providerFile(token: string, input: Binding) {
  const parts = /^(file-[a-zA-Z0-9_-]{1,180})\.([a-zA-Z0-9_-]{43})$/.exec(
    token,
  );
  if (
    !parts ||
    !timingSafeEqual(Buffer.from(parts[2]), Buffer.from(seal(parts[1], input)))
  )
    return null;
  return parts[1];
}

// The project uses DOM streams. Keep the installed Worker constructor
// signature without mixing its separate BYOB stream declarations with DOM.
declare const FixedLengthStream: new (
  ...args: ConstructorParameters<
    typeof import("@cloudflare/workers-types").FixedLengthStream
  >
) => TransformStream<Uint8Array, Uint8Array>;

// Generate the multipart framing ourselves. Never forward a client-provided
// URL, part name, original filename, cookie or authentication header.
function upload(
  stream: ReadableStream<Uint8Array>,
  size: number,
  ext: string,
  purpose: string,
) {
  const boundary = crypto.randomUUID();
  const encoder = new TextEncoder();
  const prefix = encoder.encode(
    (purpose
      ? `--${boundary}\r\nContent-Disposition: form-data; name="purpose"\r\n\r\n${purpose}\r\n`
      : "") +
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="attachment.${ext}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
  );
  const suffix = encoder.encode(`\r\n--${boundary}--\r\n`);
  const reader = stream.getReader();
  let remaining = size;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(prefix);
    },
    async pull(controller) {
      const chunk = await reader.read();
      if (chunk.done) {
        reader.releaseLock();
        if (remaining !== 0) throw new InvalidEnvelope();
        controller.enqueue(suffix);
        controller.close();
      } else {
        remaining -= chunk.value.byteLength;
        if (remaining < 0) {
          await reader.cancel();
          throw new InvalidEnvelope();
        }
        controller.enqueue(chunk.value);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
  return {
    type: `multipart/form-data; boundary=${boundary}`,
    body:
      typeof FixedLengthStream === "undefined"
        ? body
        : body.pipeThrough(
            new FixedLengthStream(prefix.length + size + suffix.length),
          ),
  };
}

export function mediaTask(request: Request) {
  const h = request.headers;
  const purpose = h.get("x-qq-media");
  const ext = h.get("x-qq-extension") ?? "";
  const length = h.get("content-length") ?? "";
  const size = Number(length);
  const stream = request.body;
  if (
    !stream ||
    !/^\d+$/.test(length) ||
    size <= 0 ||
    h.has("content-encoding") ||
    h.get("content-type") !== "application/octet-stream" ||
    !/^[a-z0-9]{1,10}$/.test(ext) ||
    !(
      purpose === "asr" ||
      purpose === "text_recognition" ||
      purpose === "user_data" ||
      purpose === "rich_layout_recognition"
    )
  )
    throw new InvalidEnvelope();
  const limit = (purpose === "asr" ? 8 : 25) * MiB;
  if (size > limit) throw new RouteBodyTooLargeError(limit);
  const kind =
    purpose === "asr"
      ? ("asr" as const)
      : purpose === "text_recognition"
        ? ("ocr" as const)
        : ("file" as const);
  const path = kind === "file" ? "/files" : `/v1/tools/${kind}`;
  return {
    purpose: kind,
    run(input: ChannelRun) {
      return measureTool(input.meter, `deepseek-${kind}`, async () => {
        const { key, signal, transport = fetch } = input;
        const form = upload(stream, size, ext, kind === "asr" ? "" : purpose);
        const response = await transport(`https://api.deepseek.com${path}`, {
          method: "POST",
          redirect: "manual",
          signal,
          headers: {
            authorization: `Bearer ${key}`,
            "content-type": form.type,
          },
          body: form.body,
        });
        if (!response.ok) throw Error("media unavailable");
        const bytes = await readBodyWithinLimit(
          { body: response.body, headers: response.headers, signal },
          kind === "ocr" ? 4 * MiB : 128 * 1024,
        );
        const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
        if (kind === "asr") return audio.parse(parsed);
        if (kind === "ocr") {
          const doc = document.parse(parsed);
          if (
            doc.pages.length !== doc.page_count ||
            doc.pages.some((p, i) => p.index !== i)
          )
            throw Error("incomplete recognition");
          return doc;
        }
        const item = file.parse(parsed);
        return { ...item, id: `${item.id}.${seal(item.id, input)}` };
      });
    },
  };
}
