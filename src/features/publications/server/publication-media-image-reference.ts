import type {
  CloudflareR2Bucket,
  CloudflareR2Object,
} from "@/lib/adapters/cloudflare-runtime";
import { normalizeRasterContentType } from "@/lib/storage/raster-content-type";
import {
  matchesContentAddressedImageReferenceBody,
  parseContentAddressedImageReference,
  readContentAddressedImageBytes,
  readContentAddressedImageTarget,
} from "./publication-image-target";

export async function readPublicationMediaImageReference(
  bucket: CloudflareR2Bucket,
  marker: CloudflareR2Object,
  input: { r2Key: string; sha256: string; size: number; contentType: string },
) {
  const target = parseContentAddressedImageReference(marker);
  // An old claim can carry the upstream header. Bind that claim explicitly
  // and still verify the actual type and bytes against the managed target.
  const original = marker.customMetadata?.["original-content-type"];
  if (
    target?.kind !== "image" ||
    target.digest !== input.sha256 ||
    target.size !== input.size ||
    (original !== undefined &&
      (original !== input.contentType ||
        normalizeRasterContentType(original) !== original)) ||
    (original === undefined && target.contentType !== input.contentType)
  ) {
    await marker.body?.cancel();
    return null;
  }
  const read = (key: string) => bucket.get(key);
  if (
    !(await matchesContentAddressedImageReferenceBody(
      marker,
      input.r2Key,
      read,
      target.digest,
    ))
  )
    return null;
  const object = await readContentAddressedImageTarget(target, read);
  if (!object) return null;
  const bytes = await readContentAddressedImageBytes(target, object);
  return bytes && { bytes, etag: target.etag, contentType: target.contentType };
}
