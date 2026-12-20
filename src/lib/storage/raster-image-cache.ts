import type {
  CloudflareR2Bucket,
  CloudflareR2Object,
} from "@/lib/adapters/cloudflare-runtime";
import { normalizeRasterContentType } from "./raster-content-type";
import { RASTER_IMAGE_MAX_BYTES } from "./read-raster-image";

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

// Conditional R2 reads can return metadata alone. Check the representation
// before honoring a validator, including when repairing a legacy empty entry.
export async function readCachedImage(
  bucket: CloudflareR2Bucket,
  key: string,
  request: Request,
  cache: HeadersInit,
): Promise<{ response: Response } | { previousEtag?: string }> {
  const condition = request.headers.get("If-None-Match");
  const validCondition =
    condition &&
    /^(?:\*|(?:W\/)?"[^"\s,]*"(?:\s*,\s*(?:W\/)?"[^"\s,]*")*)$/.test(condition);
  const options = validCondition
    ? { onlyIf: new Headers({ "If-None-Match": condition }) }
    : undefined;
  const readObject = () =>
    options ? bucket.get(key, options) : bucket.get(key);
  const object = await readObject().catch(async (error: unknown) => {
    // R2 appends its ServiceUnavailable code to the binding error message.
    if (!(error instanceof Error) || !error.message.endsWith("(10043)")) {
      throw error;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    return readObject();
  });
  if (!object) return {};
  const contentType = archivedImageType(object);
  if (contentType) {
    const etag = object.etag ? normalizeEtag(object.etag) : undefined;
    const headers = imageResponseHeaders(cache, etag);
    if (etag && requestMatchesEtag(request, etag)) {
      await object.body?.cancel();
      return { response: new Response(null, { status: 304, headers }) };
    }
    if (object.body) {
      headers.set("Content-Type", contentType);
      headers.set("Content-Length", String(object.size));
      return { response: new Response(object.body, { headers }) };
    }
  }
  await object.body?.cancel();
  return { previousEtag: object.etag };
}

export function storeRasterImage(
  bucket: CloudflareR2Bucket,
  key: string,
  bytes: Uint8Array<ArrayBuffer>,
  contentType: string,
  previousEtag?: string,
) {
  return bucket.put(key, bytes, {
    httpMetadata: { contentType },
    onlyIf: previousEtag
      ? { etagMatches: previousEtag }
      : { etagDoesNotMatch: "*" },
  });
}
