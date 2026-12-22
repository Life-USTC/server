import { createHash } from "node:crypto";
import { PUBLICATION_UPLOAD_CHUNK_BYTES as CHUNK_BYTES } from "@/features/publications/lib/publication-ingestion-limits";
import type { CloudflareR2Bucket } from "@/lib/adapters/cloudflare-runtime";

const CHUNK_PREFIX = "publication-upload-chunks/v1/";
const DIGEST = /^[a-f0-9]{64}$/;
const GENERATION =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export class PublicationChunkError extends Error {}

class PublicationChunkInterruptedError extends Error {}

class WholeObjectMismatchError extends PublicationChunkError {}

type ObjectManifest = {
  contentType: string;
  kind: "asset" | "media";
  r2Key: string;
  sha256: string;
  size: number;
};

type Chunk = {
  index: number;
  nextOffset: number;
  sha256: string;
  size: number;
  start: number;
};

type Session = { marker: string; etag: string; prefix: string };

export function parsePublicationChunk(input: {
  contentRange: string | null | undefined;
  chunkSha256: string | null | undefined;
  size: number;
  objectSize: number;
}): Chunk {
  const range = /^bytes (\d{1,10})-(\d{1,10})\/(\d{1,10})$/.exec(
    input.contentRange ?? "",
  );
  if (!range || !input.chunkSha256 || !DIGEST.test(input.chunkSha256)) {
    throw new PublicationChunkError("Invalid publication object chunk headers");
  }
  const start = Number(range[1]);
  const end = Number(range[2]);
  const total = Number(range[3]);
  if (
    total !== input.objectSize ||
    start >= total ||
    start % CHUNK_BYTES !== 0 ||
    end !== Math.min(start + CHUNK_BYTES, total) - 1 ||
    input.size !== end - start + 1
  ) {
    throw new PublicationChunkError(
      "Chunk range does not match object manifest",
    );
  }
  return {
    start,
    index: start / CHUNK_BYTES,
    nextOffset: end + 1,
    sha256: input.chunkSha256,
    size: input.size,
  };
}

async function* streamBytes(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  let done = false;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) {
        done = true;
        return;
      }
      if (next.value.byteLength > 0) yield next.value;
    }
  } finally {
    if (!done) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function publicationStreamChecksum(
  body: ReadableStream<Uint8Array>,
  size: number,
) {
  const hash = createHash("sha256");
  let received = 0;
  for await (const bytes of streamBytes(body)) {
    received += bytes.byteLength;
    if (received > size) return null;
    hash.update(bytes);
  }
  return received === size ? hash.digest("hex") : null;
}

async function verifiedChunkBytes(
  body: ReadableStream<Uint8Array>,
  chunk: Chunk,
) {
  // The range parser bounds this allocation at one 16 MiB chunk, even if
  // the client stream is larger than the declared Content-Length.
  const bytes = new Uint8Array(chunk.size);
  let offset = 0;
  for await (const part of streamBytes(body)) {
    if (offset + part.byteLength > chunk.size) {
      throw new PublicationChunkError("Chunk length does not match range");
    }
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  if (offset !== chunk.size) {
    throw new PublicationChunkError("Chunk length does not match range");
  }
  if (createHash("sha256").update(bytes).digest("hex") !== chunk.sha256) {
    throw new PublicationChunkError("Chunk checksum does not match");
  }
  return bytes;
}

function markerOptions(generation: string) {
  return { customMetadata: { generation } };
}

async function uploadSession(
  bucket: CloudflareR2Bucket,
  scope: string,
  create: boolean,
): Promise<Session | null> {
  const root = `${CHUNK_PREFIX}${scope}/`;
  const marker = `${root}active`;
  let existing = await bucket.head(marker);
  if (!existing && create) {
    const generation = crypto.randomUUID();
    await bucket.put(marker, generation, {
      ...markerOptions(generation),
      onlyIf: { etagDoesNotMatch: "*" },
    });
    existing = await bucket.head(marker);
  }
  if (!existing && !create) return null;
  const generation = existing?.customMetadata?.generation;
  if (!existing?.etag || !generation || !GENERATION.test(generation)) {
    throw new Error("Publication object upload session is unavailable");
  }
  return { marker, etag: existing.etag, prefix: `${root}${generation}/` };
}

function chunkKey(session: Session, index: number) {
  return `${session.prefix}${index}`;
}

async function retireSession(
  bucket: CloudflareR2Bucket,
  session: Session,
  parts: number,
) {
  const generation = crypto.randomUUID();
  // A failed whole-object digest must allow a new transfer on the same
  // batch. A failed storage call is retryable. A lost condition means the old
  // generation is already inactive, so only its keys are safe to delete.
  await bucket.put(session.marker, generation, {
    ...markerOptions(generation),
    onlyIf: { etagMatches: session.etag },
  });
  try {
    await bucket.delete(
      Array.from({ length: parts }, (_, i) => chunkKey(session, i)),
    );
  } catch {
    // R2 expiration on the private prefix also removes abandoned sessions.
    // Cleanup can't invalidate a correctly linked object or its receipt.
    console.warn("Could not remove publication object upload chunks");
  }
}

async function requirePreviousChunks(
  bucket: CloudflareR2Bucket,
  session: Session,
  index: number,
  parts: number,
) {
  if (!index) return;
  const listing = await bucket.list({
    prefix: session.prefix,
    limit: parts + 1,
  });
  const sizes = new Map(listing.objects.map((o) => [o.key, o.size]));
  for (let i = 0; i < index; i++) {
    const size = sizes.get(chunkKey(session, i));
    if (size === CHUNK_BYTES) continue;
    if (size !== undefined) {
      throw new WholeObjectMismatchError("Stored chunk length differs");
    }
    // Seeing a later staged part proves this prefix had already existed.
    // Preserve retryability when a final PUT is retried before a fresh
    // transfer has sent that prefix again.
    if (
      listing.objects.some(
        ({ key }) => Number(key.slice(session.prefix.length)) > i,
      ) ||
      (await bucket.head(session.marker))?.etag !== session.etag
    ) {
      throw new PublicationChunkInterruptedError(
        "Publication chunk prefix disappeared",
      );
    }
    throw new PublicationChunkError(
      `Expected publication chunk at byte ${i * CHUNK_BYTES}`,
    );
  }
}

async function saveChunk(
  bucket: CloudflareR2Bucket,
  session: Session,
  chunk: Chunk,
  bytes: Uint8Array,
) {
  const key = chunkKey(session, chunk.index);
  const saved = await bucket.put(key, bytes, {
    onlyIf: { etagDoesNotMatch: "*" },
    sha256: chunk.sha256,
  });
  if (saved !== null) return;

  const existing = await bucket.get(key);
  if (!existing) {
    throw new PublicationChunkInterruptedError(
      "Previously staged chunk disappeared",
    );
  }
  if (
    (await publicationStreamChecksum(existing.body, chunk.size)) !==
    chunk.sha256
  ) {
    throw new PublicationChunkError("Conflicting publication object chunk");
  }
}

const { FixedLengthStream } = globalThis as typeof globalThis & {
  FixedLengthStream: new (
    length: number,
  ) => TransformStream<Uint8Array, Uint8Array>;
};

async function assembleChunks(
  bucket: CloudflareR2Bucket,
  session: Session,
  object: ObjectManifest,
  parts: number,
) {
  let failure: Error | undefined;
  async function* verifiedStream() {
    try {
      const hash = createHash("sha256");
      let tail: Uint8Array | undefined;
      for (let i = 0; i < parts; i++) {
        const expected = Math.min(CHUNK_BYTES, object.size - i * CHUNK_BYTES);
        const stored = await bucket.get(chunkKey(session, i));
        if (!stored) {
          throw new PublicationChunkInterruptedError(
            "Previously staged chunk disappeared",
          );
        }
        if (stored.size !== expected) {
          await stored.body.cancel();
          throw new WholeObjectMismatchError("Stored chunk length differs");
        }
        let received = 0;
        for await (const bytes of streamBytes(stored.body)) {
          received += bytes.byteLength;
          if (received > expected) {
            throw new WholeObjectMismatchError("Stored chunk length differs");
          }
          hash.update(bytes);
          // Leave the destination stream incomplete until the entire digest
          // has passed validation, even if the provider omits checksums.
          if (i === parts - 1 && received === expected) tail = bytes;
          else yield bytes;
        }
        if (received !== expected) {
          throw new WholeObjectMismatchError("Stored chunk length differs");
        }
      }
      if (!tail || hash.digest("hex") !== object.sha256) {
        throw new WholeObjectMismatchError(
          "Object content does not match manifest",
        );
      }
      yield tail;
    } catch (error) {
      if (error instanceof Error) failure = error;
      throw error;
    }
  }

  const iterator = verifiedStream();
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const part = await iterator.next();
        if (part.done) controller.close();
        else controller.enqueue(part.value);
      },
      async cancel() {
        await iterator.return();
      },
    },
    { highWaterMark: 0 },
  );
  try {
    await bucket.put(
      object.r2Key,
      body.pipeThrough(new FixedLengthStream(object.size)),
      {
        customMetadata: { kind: object.kind, sha256: object.sha256 },
        httpMetadata: { contentType: object.contentType },
        sha256: object.sha256,
      },
    );
  } catch (error) {
    throw failure ?? error;
  }
}

export async function uploadPublicationChunk(input: {
  bucket: CloudflareR2Bucket;
  scope: string;
  object: ObjectManifest;
  body: ReadableStream<Uint8Array>;
  chunk: Chunk;
  alreadyLinked: boolean;
  verifyFinal: () => Promise<boolean>;
}): Promise<(() => Promise<void>) | null> {
  const { bucket, scope, object, chunk } = input;
  const parts = Math.ceil(object.size / CHUNK_BYTES);
  const final = chunk.nextOffset === object.size;
  const bytes = await verifiedChunkBytes(input.body, chunk);

  async function replay() {
    const stored = await bucket.get(object.r2Key, {
      range: { offset: chunk.start, length: chunk.size },
    });
    if (
      !stored ||
      (await publicationStreamChecksum(stored.body, chunk.size)) !==
        chunk.sha256
    ) {
      throw new PublicationChunkError("Conflicting publication object chunk");
    }
    if (!final) return null;
    return async () => {
      const active = await uploadSession(bucket, scope, false);
      if (active) await retireSession(bucket, active, parts);
    };
  }

  if (input.alreadyLinked && (await input.verifyFinal())) return replay();

  const session = await uploadSession(bucket, scope, true);
  if (!session)
    throw new Error("Publication object upload session is unavailable");
  try {
    await requirePreviousChunks(bucket, session, chunk.index, parts);
    await saveChunk(bucket, session, chunk, bytes);
    if ((await bucket.head(session.marker))?.etag !== session.etag) {
      await bucket
        .delete(chunkKey(session, chunk.index))
        .catch(() => undefined);
      throw new PublicationChunkInterruptedError(
        "Publication object upload has restarted",
      );
    }
    if (!final) return null;
    await assembleChunks(bucket, session, object, parts);
    return () => retireSession(bucket, session, parts);
  } catch (error) {
    // Concurrent finalization can publish and retire the temporary chunks
    // while this request is reading them. Prove the replay against the
    // completed object before reporting a failed transfer.
    if (
      (error instanceof PublicationChunkError ||
        error instanceof PublicationChunkInterruptedError) &&
      (await input.verifyFinal())
    ) {
      return replay();
    }
    if (error instanceof WholeObjectMismatchError) {
      await retireSession(bucket, session, parts);
    }
    throw error;
  }
}
