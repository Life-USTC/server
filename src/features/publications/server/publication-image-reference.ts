import type { CloudflareR2Object } from "@/lib/adapters/cloudflare-runtime";
import {
  normalizeEtag,
  requestMatchesEtag,
} from "@/lib/storage/r2-revalidation";
import { imageResponseHeaders } from "@/lib/storage/raster-image-cache";
import {
  matchesContentAddressedImageReferenceBody,
  parseContentAddressedImageReference,
  type ReadImageObject,
  readContentAddressedImageBytes,
  readContentAddressedImageTarget,
} from "./publication-image-target";
import {
  PUBLICATION_OBJECT_CACHE_HEADERS,
  readPublicObject,
} from "./publication-public-objects";

async function readContentAddressedTarget(
  marker: CloudflareR2Object,
  sourceKey: string,
  readMarker: ReadImageObject,
  readTarget: ReadImageObject,
) {
  const target = parseContentAddressedImageReference(marker);
  if (!target) {
    await marker.body?.cancel();
    return null;
  }
  if (
    !(await matchesContentAddressedImageReferenceBody(
      marker,
      sourceKey,
      readMarker,
      target.digest,
    ))
  ) {
    return null;
  }
  if (target.kind === "media") {
    const record = await readPublicObject({
      kind: target.kind,
      sha256: target.digest,
    });
    if (
      record?.r2Key !== target.key ||
      record.size !== target.size ||
      record.contentType !== target.contentType
    ) {
      return null;
    }
  }
  const object = await readContentAddressedImageTarget(target, readTarget);
  return object && { target, object };
}

export async function hasContentAddressedImageTarget(
  marker: CloudflareR2Object,
  sourceKey: string,
  readMarker: ReadImageObject,
  headTarget: ReadImageObject,
) {
  return Boolean(
    await readContentAddressedTarget(marker, sourceKey, readMarker, headTarget),
  );
}

export async function readContentAddressedImageResponse(
  marker: CloudflareR2Object,
  sourceKey: string,
  read: ReadImageObject,
  request: Request,
  cache: HeadersInit,
) {
  const resolved = await readContentAddressedTarget(
    marker,
    sourceKey,
    read,
    read,
  );
  if (!resolved) return null;
  const { target, object } = resolved;
  // Verify the immutable bytes before honoring a conditional request.
  const bytes = await readContentAddressedImageBytes(target, object);
  if (!bytes) return null;

  const etag = normalizeEtag(target.etag);
  const headers = imageResponseHeaders(
    target.kind === "media" ? PUBLICATION_OBJECT_CACHE_HEADERS : cache,
    etag,
  );
  headers.set("Content-Type", target.contentType);
  if (requestMatchesEtag(request, etag))
    return new Response(null, { status: 304, headers });
  headers.set("Content-Length", String(target.size));
  return new Response(bytes, { headers });
}
