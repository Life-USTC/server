/**
 * Bounded JSON request-body reading for REST adapters.
 *
 * Workers enforce a hard per-isolate memory ceiling. `request.json()` buffers
 * and parses the whole body first, so an oversized payload exhausts the isolate
 * (`exceededMemory`) before any schema can reject it. Reading through the body
 * stream with a byte budget turns that crash into a deterministic 413.
 */
export class RouteBodyTooLargeError extends Error {
  readonly maxBytes: number;

  constructor(maxBytes: number) {
    super(`Request body must not exceed ${maxBytes} bytes`);
    this.name = "RouteBodyTooLargeError";
    this.maxBytes = maxBytes;
  }
}

function concatChunks(chunks: Uint8Array[], total: number) {
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Stop buffering at the byte budget and release the reader on every exit. */
export async function readBodyWithinLimit(
  request: Pick<Request, "headers" | "body" | "signal">,
  maxBytes: number,
  signal: AbortSignal = request.signal,
): Promise<Uint8Array<ArrayBuffer>> {
  signal.throwIfAborted();
  const declaredLength = request.headers.get("content-length");
  if (
    declaredLength &&
    /^\d+$/.test(declaredLength) &&
    Number(declaredLength) > maxBytes
  ) {
    throw new RouteBodyTooLargeError(maxBytes);
  }
  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const cancel = () => {
    void reader.cancel(signal.reason).catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        // A broken or stalled cancellation hook must not mask/delay the 413.
        void reader.cancel().catch(() => {});
        throw new RouteBodyTooLargeError(maxBytes);
      }
      chunks.push(value);
    }
    return concatChunks(chunks, total);
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

export async function readJsonBodyWithinLimit(
  request: Request,
  maxBytes: number,
): Promise<unknown> {
  return JSON.parse(
    new TextDecoder().decode(await readBodyWithinLimit(request, maxBytes)),
  );
}
