import { createHash } from "node:crypto";
import type {
  CloudflareR2Bucket,
  CloudflareR2Object,
} from "@/lib/adapters/cloudflare-runtime";
import {
  detectRasterContentType,
  normalizeRasterContentType,
} from "@/lib/storage/raster-content-type";
import { RASTER_IMAGE_PROBE_BYTES } from "@/lib/storage/read-raster-image";
import { PublicationJpegFrame } from "./publication-jpeg";

export const PUBLICATION_IMAGE_MAX_BYTES = 64 * 1024 * 1024;

export type PublicationImageUpload = {
  request: Request;
  sha256: string;
  size: number;
  contentType: string;
};

type FixedLengthStream = new (
  length: number,
) => {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
};

class InvalidImage extends Error {}
class ArchiveConflict extends Error {}

let largeUploadActive = false;

async function readChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const result = await reader.read();
  signal.throwIfAborted();
  return result.done ? undefined : result.value;
}

function boundedUpload(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  size: number,
  signal: AbortSignal,
) {
  let received = 0;
  let complete = false;
  let malformed = false;
  const read = async () => {
    if (complete || malformed) return;
    try {
      const chunk = await readChunk(reader, signal);
      if (!chunk) complete = true;
      else received += chunk.byteLength;
      if (received > size || (complete && received !== size))
        throw new InvalidImage();
      return chunk;
    } catch (error) {
      malformed = true;
      if (signal.aborted) throw error;
      throw new InvalidImage();
    }
  };
  return {
    read,
    get complete() {
      return complete;
    },
    async discard() {
      // Drain only an already admitted request, under its original byte and
      // time limits. This lets the proxy relay the rejection to its sender.
      while (await read()) {
        /* discard this chunk */
      }
    },
  };
}

async function readImageStart(read: ReturnType<typeof boundedUpload>["read"]) {
  const head = new Uint8Array(RASTER_IMAGE_PROBE_BYTES);
  let offset = 0;
  let rest: Uint8Array | undefined;
  while (offset < head.length) {
    rest = await read();
    if (!rest) break;
    const size = Math.min(rest.length, head.length - offset);
    head.set(rest.subarray(0, size), offset);
    offset += size;
    rest = rest.subarray(size);
  }
  return { head: head.subarray(0, offset), rest };
}

async function* imageChunks(
  start: Awaited<ReturnType<typeof readImageStart>>,
  read: ReturnType<typeof boundedUpload>["read"],
) {
  yield start.head;
  if (start.rest?.length) yield start.rest;
  start.rest = undefined;
  for (;;) {
    const chunk = await read();
    if (!chunk) return;
    yield chunk;
  }
}

// A repair must match the old bytes exactly, even when the old file is large.
// Consume just as much of the old stream as the new stream has supplied.
function archivePrefix(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  size: number,
  signal: AbortSignal,
) {
  let offset = 0;
  let pending: Uint8Array | undefined;
  return {
    async check(bytes: Uint8Array) {
      let pos = 0;
      while (offset < size && pos < bytes.length) {
        if (!pending?.length) {
          const chunk = await readChunk(reader, signal);
          if (!chunk || offset + chunk.length > size)
            throw new Error("Could not read archived JPEG prefix");
          pending = chunk;
          if (!pending.length) continue;
        }
        const length = Math.min(pending.length, bytes.length - pos);
        if (
          Buffer.compare(
            pending.subarray(0, length),
            bytes.subarray(pos, pos + length),
          )
        )
          throw new ArchiveConflict();
        pending =
          length === pending.length ? undefined : pending.subarray(length);
        offset += length;
        pos += length;
      }
    },
    async finish() {
      if (offset !== size) throw new Error("Incomplete archived JPEG prefix");
      for (;;) {
        const chunk = await readChunk(reader, signal);
        if (!chunk) return;
        if (chunk.length) throw new Error("Unexpected archived JPEG bytes");
      }
    },
  };
}

export async function archiveLargePublicationImage(
  bucket: CloudflareR2Bucket,
  key: string,
  upload: PublicationImageUpload,
  previous: CloudflareR2Object | null,
  mode: "store" | "keep" | "repair-jpeg",
) {
  const { request, size, sha256 } = upload;
  if (
    !request.body ||
    (mode !== "keep" && !normalizeRasterContentType(upload.contentType)) ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > PUBLICATION_IMAGE_MAX_BYTES
  ) {
    return "invalid_image";
  }
  const Stream = (globalThis as { FixedLengthStream?: FixedLengthStream })
    .FixedLengthStream;
  if (!Stream || largeUploadActive) {
    return "unavailable";
  }

  const reader = request.body.getReader();
  largeUploadActive = true;
  const transfer = new AbortController();
  const timeout = new DOMException("Image upload timed out", "TimeoutError");
  const timer = setTimeout(() => transfer.abort(timeout), 60_000);
  const signal = AbortSignal.any([transfer.signal, request.signal]);
  const input = boundedUpload(reader, size, signal);
  let previousReader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let writer: WritableStreamDefaultWriter<Uint8Array> | undefined;
  let stored: Promise<{ error?: unknown }> | undefined;
  const storageFailed = (error: unknown) => {
    // An R2 conflict or output error must not cancel the incoming request.
    void writer?.abort(error).catch(() => undefined);
    return { error };
  };
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
    void previousReader?.cancel().catch(() => undefined);
    void writer?.abort(signal.reason).catch(() => undefined);
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (mode === "keep") {
      await input.discard();
      return "already_archived";
    }
    const start = await readImageStart(input.read);
    const type = detectRasterContentType(start.head);
    if (!type) throw new InvalidImage();
    const jpeg = type === "image/jpeg" ? new PublicationJpegFrame() : undefined;
    if (jpeg && !jpeg.append(start.head)) throw new InvalidImage();
    if (mode === "repair-jpeg") {
      if (type !== "image/jpeg" || !previous?.etag) throw new ArchiveConflict();
      const old = await bucket.get(key);
      if (!old || old.size !== previous.size || old.etag !== previous.etag) {
        await old?.body.cancel().catch(() => undefined);
        throw new ArchiveConflict();
      }
      previousReader = old.body.getReader();
    }
    signal.throwIfAborted();

    const prefix =
      previousReader && previous
        ? archivePrefix(previousReader, previous.size, signal)
        : undefined;
    const digest = createHash("sha256");
    const stream = new Stream(size);
    writer = stream.writable.getWriter();
    stored = bucket
      .put(key, stream.readable, {
        httpMetadata: { contentType: type },
        customMetadata: { verifiedRasterType: type },
        sha256: Uint8Array.from(Buffer.from(sha256, "hex")).buffer,
        onlyIf: previous?.etag
          ? { etagMatches: previous.etag }
          : { etagDoesNotMatch: "*" },
      })
      .then(
        (result) =>
          result === null ? storageFailed(new ArchiveConflict()) : {},
        storageFailed,
      );

    let count = 0;
    let finalByte: number | undefined;
    for await (const chunk of imageChunks(start, input.read)) {
      if (!chunk.length) continue;
      if (jpeg && count > 0 && !jpeg.append(chunk)) throw new InvalidImage();
      count += chunk.length;
      digest.update(chunk);
      await prefix?.check(chunk);
      // R2 can commit after receiving the declared length. Hold the last
      // byte until EOF and all checksum, framing and prefix checks pass.
      let payload = chunk;
      if (count === size) {
        finalByte = chunk[chunk.length - 1];
        payload = chunk.subarray(0, -1);
      }
      if (payload.length) await writer.write(payload);
    }
    if (
      count !== size ||
      finalByte === undefined ||
      digest.digest("hex") !== sha256 ||
      (jpeg && jpeg.end === undefined)
    )
      throw new InvalidImage();
    if (prefix && (jpeg?.end ?? 0) <= (previous?.size ?? 0))
      throw new ArchiveConflict();
    await prefix?.finish();
    signal.throwIfAborted();
    await writer.write(Uint8Array.of(finalByte));
    await writer.close();
    const result = await stored;
    if ("error" in result) throw result.error;
    return "archived";
  } catch (error) {
    let cause = error;
    if (!signal.aborted) {
      try {
        await input.discard();
      } catch (drainError) {
        cause = drainError;
      }
    }
    await writer?.abort(cause).catch(() => undefined);
    const result = await stored;
    if (signal.reason === timeout) return "unavailable";
    if (cause instanceof InvalidImage) return "invalid_image";
    if (
      cause instanceof ArchiveConflict ||
      result?.error instanceof ArchiveConflict
    )
      return "already_archived";
    throw cause;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    if (!input.complete) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
    await previousReader?.cancel().catch(() => undefined);
    previousReader?.releaseLock();
    writer?.releaseLock();
    largeUploadActive = false;
  }
}
