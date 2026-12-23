// PostgreSQL needs a literal LIMIT for the candidate plan. CI checks a full
// page against this value before the worker uses it to detect the last batch.
export const PUBLICATION_EMBEDDING_BATCH_SIZE = 32;

export const PUBLICATION_INGESTION_BATCH_MAX_ITEMS = 100;

// A revision must contain its complete set of linked documents. For example,
// a lecture archive can have 146 attachments plus HTML and Markdown bodies.
export const PUBLICATION_REVISION_MAX_OBJECTS = 200;

export const PUBLICATION_SINGLE_UPLOAD_MAX_BYTES = 32 * 1024 * 1024;
// PublicationObject.size and the upload claim use signed 32-bit columns.
export const PUBLICATION_LARGE_OBJECT_MAX_BYTES = 2 ** 31 - 1;
export const PUBLICATION_UPLOAD_CHUNK_BYTES = 16 * 1024 * 1024;

export function publicationObjectMaxBytes(kind: string) {
  return kind === "asset" || kind === "media"
    ? PUBLICATION_LARGE_OBJECT_MAX_BYTES
    : PUBLICATION_SINGLE_UPLOAD_MAX_BYTES;
}

/**
 * Maximum accepted `POST /api/ingestion/publications/batches` body size.
 *
 * The item cap alone does not bound memory: a 100-item batch may legally carry
 * 100 × 5 MB of `bodyText`, so `request.json()` can exhaust the Workers isolate
 * (`exceededMemory`) before validation runs. This byte budget is the memory
 * bound; it is enforced while the body streams in, and an oversized batch is
 * refused whole with 413 rather than truncated.
 *
 * The crawler builds batches against its own hard `DEFAULT_MAX_BATCH_BYTES`
 * ceiling of 2 MiB (it refuses to be configured any higher), so this leaves
 * four times the headroom over the largest batch the producer can emit.
 */
export const PUBLICATION_INGESTION_BATCH_MAX_BODY_BYTES = 8 * 1024 * 1024;
