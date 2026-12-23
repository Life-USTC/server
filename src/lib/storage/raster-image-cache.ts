import type {
  CloudflareR2Bucket,
  CloudflareR2Object,
} from "@/lib/adapters/cloudflare-runtime";
import { logAppEvent } from "@/lib/log/app-logger";
import {
  normalizeEtag,
  requestMatchesEtag,
  revalidationOptions,
} from "@/lib/storage/r2-revalidation";
import { normalizeRasterContentType } from "./raster-content-type";
import {
  RASTER_IMAGE_MAX_BYTES,
  RASTER_IMAGE_PROBE_BYTES,
  readRasterImage,
  withImageDeadline,
} from "./read-raster-image";

export function imageResponseHeaders(cache: HeadersInit, etag?: string) {
  const headers = new Headers(cache);
  if (etag) headers.set("ETag", etag);
  headers.set("X-Content-Type-Options", "nosniff");
  return headers;
}

export function archivedImageType(
  object: CloudflareR2Object | null,
  maxBytes = RASTER_IMAGE_MAX_BYTES,
) {
  if (!object || object.size <= 0 || object.size > maxBytes) return undefined;
  return normalizeRasterContentType(object.httpMetadata?.contentType);
}

async function readObjectWithRetry(
  bucket: CloudflareR2Bucket,
  key: string,
  options?: { onlyIf: Headers },
) {
  const readObject = () =>
    options ? bucket.get(key, options) : bucket.get(key);
  return readObject().catch(async (error: unknown) => {
    // R2 appends its ServiceUnavailable code to the binding error message.
    if (!(error instanceof Error) || !error.message.endsWith("(10043)")) {
      throw error;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    return readObject();
  });
}

function needsVerification(object: CloudflareR2Object, maxBytes: number) {
  const type = archivedImageType(object, maxBytes);
  return Boolean(type && object.customMetadata?.verifiedRasterType !== type);
}

async function inspectLargeImageType(
  bucket: CloudflareR2Bucket,
  key: string,
  object: CloudflareR2Object,
  declared: string,
) {
  const length = RASTER_IMAGE_PROBE_BYTES;
  const prefix = await bucket.get(key, { range: { offset: 0, length } });
  if (
    !prefix ||
    !object.etag ||
    prefix.etag !== object.etag ||
    prefix.size !== object.size
  ) {
    await prefix?.body.cancel();
    throw new Error("Could not verify the same archived image version");
  }
  const image = await withImageDeadline((signal) =>
    readRasterImage(new Response(prefix.body), declared, signal, length),
  );
  if ("reason" in image) {
    if (image.reason === "content_type") return;
    throw new Error("Could not read archived image prefix");
  }
  if (image.bytes.length !== length)
    throw new Error("Incomplete archived image prefix");
  return image.contentType;
}

export async function readCachedImage(
  bucket: CloudflareR2Bucket,
  key: string,
  request: Request,
  cache: HeadersInit,
  defer?: (promise: Promise<unknown>) => void,
  maxBytes = RASTER_IMAGE_MAX_BYTES,
  resolveReference?: (
    object: CloudflareR2Object,
    read: (target: string) => Promise<CloudflareR2Object | null>,
  ) => Promise<
    | { key: string; object: CloudflareR2Object }
    | { response: Response }
    | { unavailableReference: true }
    | null
  >,
): Promise<
  | { response: Response }
  | { unavailableReference: true }
  | { previousEtag?: string; tooLarge?: true }
> {
  let object = await readObjectWithRetry(
    bucket,
    key,
    revalidationOptions(request),
  );
  if (
    object &&
    resolveReference &&
    !archivedImageType(object, maxBytes) &&
    object.size <= maxBytes
  ) {
    // A reference has its own validator. Fetch the target unconditionally so
    // the response body and its identity are checked on the same R2 version.
    const resolved = await resolveReference(object, (target) =>
      readObjectWithRetry(bucket, target),
    );
    if (resolved) {
      await object.body?.cancel().catch(() => undefined);
      if (!("key" in resolved)) return resolved;
      key = resolved.key;
      object = resolved.object;
    }
  }
  // R2 can return metadata alone for a matching validator. Only a verified
  // representation can answer that request without inspecting its bytes.
  if (object && !object.body && needsVerification(object, maxBytes)) {
    object = await readObjectWithRetry(bucket, key);
  }
  if (!object) return {};
  if (object.size > maxBytes) {
    await object.body?.cancel();
    return { tooLarge: true, previousEtag: object.etag };
  }
  const declared = archivedImageType(object, maxBytes);
  if (!declared) {
    await object.body?.cancel();
    return { previousEtag: object.etag };
  }

  let body: BodyInit | undefined = object.body;
  let contentType = declared;
  const verify = needsVerification(object, maxBytes);
  if (verify && object.size > RASTER_IMAGE_MAX_BYTES) {
    // The range and response body must come from the same R2 version.
    // Leave large archives in place instead of copying them to refresh metadata.
    const type = await inspectLargeImageType(
      bucket,
      key,
      object,
      declared,
    ).catch(async (error: unknown) => {
      await object?.body?.cancel().catch(() => undefined);
      throw error;
    });
    if (!type) {
      await object.body?.cancel();
      return { previousEtag: object.etag };
    }
    contentType = type;
  } else if (verify) {
    if (!object.body) return { previousEtag: object.etag };
    const response = new Response(object.body);
    const image = await withImageDeadline((signal) =>
      readRasterImage(response, declared, signal),
    );
    if ("reason" in image) {
      if (image.reason === "timeout" || image.reason === "body_read_failed") {
        throw new Error("Could not read cached raster image");
      }
      return { previousEtag: object.etag };
    }
    if (image.bytes.byteLength !== object.size) {
      throw new Error("Incomplete cached raster image");
    }
    contentType = image.contentType;
    body = image.bytes;
    // Do not overwrite a replacement that arrived while reading the old body.
    if (object.etag) {
      const repair = storeRasterImage(
        bucket,
        key,
        image.bytes,
        contentType,
        object.etag,
        object,
      ).catch(() => {
        logAppEvent("warn", "Failed to update cached image metadata", {
          source: "raster-image",
        });
      });
      if (defer) defer(repair);
      else await repair;
    }
  }
  const etag = object.etag ? normalizeEtag(object.etag) : undefined;
  const headers = imageResponseHeaders(cache, etag);
  headers.set("Content-Type", contentType);
  // Metadata-only corrections leave the byte ETag unchanged. Send the
  // corrected representation even to a client holding that old validator.
  if (contentType === declared && etag && requestMatchesEtag(request, etag)) {
    if (body === object.body) await object.body?.cancel();
    return { response: new Response(null, { status: 304, headers }) };
  }
  if (!body) return { previousEtag: object.etag };
  headers.set("Content-Length", String(object.size));
  return { response: new Response(body, { headers }) };
}

export function storeRasterImage(
  bucket: CloudflareR2Bucket,
  key: string,
  bytes: Uint8Array<ArrayBuffer>,
  contentType: string,
  previousEtag?: string,
  // Preserve the original metadata and checksum only for a byte-identical repair.
  existing?: CloudflareR2Object,
) {
  return bucket.put(key, bytes, {
    httpMetadata: { ...existing?.httpMetadata, contentType },
    customMetadata: {
      ...existing?.customMetadata,
      verifiedRasterType: contentType,
    },
    ...(existing?.checksums?.sha256
      ? { sha256: existing.checksums.sha256 }
      : {}),
    onlyIf: previousEtag
      ? { etagMatches: previousEtag }
      : { etagDoesNotMatch: "*" },
  });
}
