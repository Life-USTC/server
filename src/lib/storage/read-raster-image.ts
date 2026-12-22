import {
  detectRasterContentType,
  normalizeRasterContentType,
} from "./raster-content-type";

export const RASTER_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const RASTER_IMAGE_PROBE_BYTES = 64 * 1024;

export type ImageReadFailure =
  | "timeout"
  | "content_type"
  | "response_too_large"
  | "empty_body"
  | "body_read_failed";

export async function withImageDeadline<T>(
  fetchImage: (signal: AbortSignal) => Promise<T>,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    return await fetchImage(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

type RasterImage = {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
};

// A growing buffer bounds memory even for a stream of many tiny chunks.
// Cancel a pending read explicitly if the deadline expires after the headers.
export async function readRasterImage(
  response: Request | Response,
  declaredType: string | null | undefined,
  signal: AbortSignal,
  maxBytes = RASTER_IMAGE_MAX_BYTES,
): Promise<RasterImage | { reason: ImageReadFailure }> {
  if (!normalizeRasterContentType(declaredType)) {
    await response.body?.cancel().catch(() => undefined);
    return { reason: "content_type" };
  }
  if (Number(response.headers.get("Content-Length")) > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    return { reason: "response_too_large" };
  }
  if (!response.body) return { reason: "empty_body" };

  const reader = response.body.getReader();
  const cancel = () => reader.cancel().catch(() => undefined);
  signal.addEventListener("abort", cancel, { once: true });
  let bytes = new Uint8Array(0);
  let size = 0;
  try {
    if (signal.aborted) await cancel();
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) return { reason: "timeout" };
      if (done) break;
      const nextSize = size + value.byteLength;
      if (nextSize > maxBytes) {
        await cancel();
        return { reason: "response_too_large" };
      }
      if (nextSize > bytes.length) {
        const capacity = Math.min(
          maxBytes,
          Math.max(nextSize, bytes.length * 2),
        );
        const buffer = new Uint8Array(capacity);
        buffer.set(bytes);
        bytes = buffer;
      }
      bytes.set(value, size);
      size = nextSize;
    }
  } catch {
    await cancel();
    return { reason: signal.aborted ? "timeout" : "body_read_failed" };
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
  if (size === 0) return { reason: "empty_body" };
  const body = bytes.subarray(0, size);
  const contentType = detectRasterContentType(body);
  return contentType
    ? { bytes: body, contentType }
    : { reason: "content_type" };
}
