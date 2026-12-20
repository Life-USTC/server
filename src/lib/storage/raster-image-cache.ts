import type {
  CloudflareR2Bucket,
  CloudflareR2Object,
} from "@/lib/adapters/cloudflare-runtime";
import { logAppEvent } from "@/lib/log/app-logger";
import { normalizeRasterContentType } from "./raster-content-type";
import {
  RASTER_IMAGE_MAX_BYTES,
  readRasterImage,
  withImageDeadline,
} from "./read-raster-image";

function normalizeEtag(etag: string) {
  const trimmed = etag.trim();
  if (trimmed.startsWith('W/"') || trimmed.startsWith('"')) return trimmed;
  return `"${trimmed.replaceAll('"', "")}"`;
}

function requestMatchesEtag(request: Request, etag: string) {
  const value = request.headers.get("If-None-Match");
  if (!value) return false;
  return value.split(",").some((candidate) => {
    const normalized = candidate.trim().replace(/^W\//, "");
    return normalized === "*" || normalized === etag;
  });
}

export function imageResponseHeaders(cache: HeadersInit, etag?: string) {
  const headers = new Headers(cache);
  if (etag) headers.set("ETag", etag);
  headers.set("X-Content-Type-Options", "nosniff");
  return headers;
}

export function archivedImageType(object: CloudflareR2Object | null) {
  if (!object || object.size <= 0 || object.size > RASTER_IMAGE_MAX_BYTES)
    return undefined;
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

function needsVerification(object: CloudflareR2Object) {
  const type = archivedImageType(object);
  return Boolean(type && object.customMetadata?.verifiedRasterType !== type);
}

export async function readCachedImage(
  bucket: CloudflareR2Bucket,
  key: string,
  request: Request,
  cache: HeadersInit,
  defer?: (promise: Promise<unknown>) => void,
): Promise<{ response: Response } | { previousEtag?: string }> {
  const condition = request.headers.get("If-None-Match");
  const validCondition =
    condition &&
    /^(?:\*|(?:W\/)?"[^"\s,]*"(?:\s*,\s*(?:W\/)?"[^"\s,]*")*)$/.test(condition);
  const options = validCondition
    ? { onlyIf: new Headers({ "If-None-Match": condition }) }
    : undefined;
  let object = await readObjectWithRetry(bucket, key, options);
  // R2 can return metadata alone for a matching validator. Only a verified
  // representation can answer that request without inspecting its bytes.
  if (object && !object.body && needsVerification(object)) {
    object = await readObjectWithRetry(bucket, key);
  }
  if (!object) return {};
  const declared = archivedImageType(object);
  if (!declared) {
    await object.body?.cancel();
    return { previousEtag: object.etag };
  }

  let body: BodyInit | undefined = object.body;
  let contentType = declared;
  if (needsVerification(object)) {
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
