import { hash } from "node:crypto";
import type { PublicationObject } from "@/generated/prisma/client";
import type { CloudflareR2Bucket } from "@/lib/adapters/cloudflare-runtime";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import { writeStorageOperationAnalytics } from "@/lib/metrics/analytics-engine";
import { normalizeEtag } from "@/lib/storage/r2-revalidation";

// At most 1 MiB of UTF-8 Markdown per isolate. No permissions, requests,
// streams or archived HTML survive the read.
const markdown = new Map<string, { etag: string; text: string }>();
const maxEntries = 64;
const maxEntryBytes = 16 * 1024;

async function readBytes(
  body: ReadableStream<Uint8Array>,
  expectedSize: number,
) {
  const reader = body.getReader();
  let bytes: Uint8Array | undefined;
  let total = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (total + chunk.value.byteLength > expectedSize) {
        await reader.cancel();
        return null;
      }
      if (!bytes && chunk.value.byteLength === expectedSize) {
        bytes = chunk.value;
      } else {
        bytes ??= new Uint8Array(expectedSize);
        bytes.set(chunk.value, total);
      }
      total += chunk.value.byteLength;
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return null;
  }

  return total === expectedSize ? (bytes ?? new Uint8Array(0)) : null;
}

export async function readVerifiedPublicationBody(
  bucket: CloudflareR2Bucket,
  object: Pick<
    PublicationObject,
    "kind" | "r2Key" | "sha256" | "contentType" | "size"
  >,
) {
  const isMarkdown = object.kind === "body_markdown";
  const cacheable = isMarkdown && object.size <= maxEntryBytes;
  const cached = cacheable ? markdown.get(object.sha256) : undefined;
  const start = monotonicNowMs();
  let event: "error" | "success" | "miss" = "error";
  let reused = false;
  try {
    const stored = cached
      ? await bucket.get(object.r2Key, {
          onlyIf: new Headers({ "If-None-Match": normalizeEtag(cached.etag) }),
        })
      : await bucket.get(object.r2Key);
    if (!stored) {
      event = "miss";
      return null;
    }
    if (
      stored.size !== object.size ||
      (stored.httpMetadata?.contentType !== undefined &&
        stored.httpMetadata.contentType !== object.contentType)
    ) {
      await stored.body?.cancel();
      return null;
    }

    // Even a cache hit requires both a current public link and live R2
    // metadata. A missing object or changed validator never uses stale text.
    if (!stored.body) {
      if (!cached || stored.etag !== cached.etag) return null;
      reused = true;
      event = "success";
      markdown.delete(object.sha256);
      markdown.set(object.sha256, cached);
      return cached.text;
    }

    const bytes = await readBytes(stored.body, object.size);
    if (!bytes || hash("sha256", bytes, "hex") !== object.sha256) return null;
    const text = new TextDecoder().decode(bytes);
    if (cacheable && stored.etag) {
      markdown.delete(object.sha256);
      if (markdown.size >= maxEntries) {
        const oldest = markdown.keys().next().value;
        if (oldest !== undefined) markdown.delete(oldest);
      }
      markdown.set(object.sha256, { etag: stored.etag, text });
    }
    event = "success";
    return text;
  } finally {
    writeStorageOperationAnalytics({
      operation: reused
        ? "publications.markdown_revalidated"
        : isMarkdown
          ? "publications.markdown"
          : "publications.html",
      event,
      ioObservedDurationMs: elapsedMs(start),
      size: event === "success" ? object.size : 0,
    });
  }
}
