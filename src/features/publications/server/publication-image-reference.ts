import { hash } from "node:crypto";
import type { CloudflareR2Object } from "@/lib/adapters/cloudflare-runtime";
import {
  normalizeEtag,
  requestMatchesEtag,
} from "@/lib/storage/r2-revalidation";
import { normalizeRasterContentType } from "@/lib/storage/raster-content-type";
import { imageResponseHeaders } from "@/lib/storage/raster-image-cache";
import {
  RASTER_IMAGE_MAX_BYTES,
  readRasterImage,
  withImageDeadline,
} from "@/lib/storage/read-raster-image";
import { publicationObjectKey } from "./publication-ingestion-keys";
import {
  PUBLICATION_OBJECT_CACHE_HEADERS,
  readPublicObject,
} from "./publication-public-objects";

export const IMAGE_REFERENCE_TYPE = "application/vnd.life-ustc.image-reference";
export const IMAGE_DIGEST_PATTERN = /^[a-f0-9]{64}$/;

type ReadObject = (key: string) => Promise<CloudflareR2Object | null>;

export function isContentAddressedImageReference(marker: CloudflareR2Object) {
  const metadata = marker.customMetadata;
  return (
    marker.httpMetadata?.contentType === IMAGE_REFERENCE_TYPE &&
    (metadata?.["target-kind"] !== undefined ||
      metadata?.["stored-size"] !== undefined ||
      metadata?.["stored-content-type"] !== undefined)
  );
}

async function readContentAddressedTarget(
  marker: CloudflareR2Object,
  sourceKey: string,
  readMarker: ReadObject,
  readTarget: ReadObject,
) {
  const metadata = marker.customMetadata;
  const kind = metadata?.["target-kind"];
  const digest = metadata?.["image-ref"];
  const etag = metadata?.["target-etag"];
  const contentType = metadata?.["stored-content-type"];
  const sizeText = metadata?.["stored-size"];
  const size = Number(sizeText);
  if (
    marker.size !== 64 ||
    (kind !== "image" && kind !== "media") ||
    !digest ||
    !IMAGE_DIGEST_PATTERN.test(digest) ||
    metadata?.["original-sha256"] !== digest ||
    metadata?.["stored-sha256"] !== digest ||
    !etag ||
    !/^[a-f0-9]{32}$/.test(etag) ||
    !contentType ||
    normalizeRasterContentType(contentType) !== contentType ||
    !sizeText ||
    !/^[1-9][0-9]{0,7}$/.test(sizeText) ||
    size > RASTER_IMAGE_MAX_BYTES
  )
    return null;

  const storedMarker = marker.body ? marker : await readMarker(sourceKey);
  if (
    !storedMarker?.body ||
    storedMarker.size !== marker.size ||
    storedMarker.etag !== marker.etag ||
    storedMarker.version !== marker.version
  ) {
    await storedMarker?.body?.cancel();
    return null;
  }
  if ((await new Response(storedMarker.body).text()) !== digest) return null;

  const key =
    kind === "media"
      ? publicationObjectKey("media", digest)
      : `publications/images/sha256/${digest.slice(0, 2)}/${digest}`;
  if (kind === "media") {
    const record = await readPublicObject({ kind, sha256: digest });
    if (
      record?.r2Key !== key ||
      record.size !== size ||
      record.contentType !== contentType
    )
      return null;
  }
  const object = await readTarget(key);
  const checksum = object?.checksums?.sha256;
  if (
    !object ||
    object.etag !== etag ||
    object.size !== size ||
    object.httpMetadata?.contentType !== contentType ||
    object.customMetadata?.kind !== kind ||
    object.customMetadata?.sha256 !== digest ||
    (checksum && Buffer.from(checksum).toString("hex") !== digest)
  ) {
    await object?.body?.cancel();
    return null;
  }
  return { kind, digest, etag, size, contentType, object };
}

export async function hasContentAddressedImageTarget(
  marker: CloudflareR2Object,
  sourceKey: string,
  readMarker: ReadObject,
  headTarget: ReadObject,
) {
  return Boolean(
    await readContentAddressedTarget(marker, sourceKey, readMarker, headTarget),
  );
}

export async function readContentAddressedImageResponse(
  marker: CloudflareR2Object,
  sourceKey: string,
  read: ReadObject,
  request: Request,
  cache: HeadersInit,
) {
  const target = await readContentAddressedTarget(
    marker,
    sourceKey,
    read,
    read,
  );
  if (!target?.object.body) return null;

  // Match the declared bytes before honoring the ETag or sending a body.
  // A mutable URL archive may repair metadata, but these targets are immutable.
  const image = await withImageDeadline((signal) =>
    readRasterImage(
      new Response(target.object.body),
      target.contentType,
      signal,
      target.size,
    ),
  );
  if (
    "reason" in image ||
    image.contentType !== target.contentType ||
    image.bytes.byteLength !== target.size ||
    hash("sha256", image.bytes, "hex") !== target.digest
  )
    return null;

  const etag = normalizeEtag(target.etag);
  const headers = imageResponseHeaders(
    target.kind === "media" ? PUBLICATION_OBJECT_CACHE_HEADERS : cache,
    etag,
  );
  headers.set("Content-Type", target.contentType);
  if (requestMatchesEtag(request, etag))
    return new Response(null, { status: 304, headers });
  headers.set("Content-Length", String(target.size));
  return new Response(image.bytes, { headers });
}
