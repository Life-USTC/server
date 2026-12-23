import { hash } from "node:crypto";
import type { CloudflareR2Object } from "@/lib/adapters/cloudflare-runtime";
import { normalizeRasterContentType } from "@/lib/storage/raster-content-type";
import {
  RASTER_IMAGE_MAX_BYTES,
  readRasterImage,
  withImageDeadline,
} from "@/lib/storage/read-raster-image";
import { publicationObjectKey } from "./publication-ingestion-keys";

export const IMAGE_REFERENCE_TYPE = "application/vnd.life-ustc.image-reference";
export const IMAGE_DIGEST_PATTERN = /^[a-f0-9]{64}$/;

export type ReadImageObject = (
  key: string,
) => Promise<CloudflareR2Object | null>;

export function isContentAddressedImageReference(marker: CloudflareR2Object) {
  // The legacy URL writer also adds stored size and MIME metadata.
  return (
    marker.httpMetadata?.contentType === IMAGE_REFERENCE_TYPE &&
    marker.customMetadata?.["target-kind"] !== undefined
  );
}

export function parseContentAddressedImageReference(
  marker: CloudflareR2Object,
) {
  const metadata = marker.customMetadata;
  const kind = metadata?.["target-kind"];
  const digest = metadata?.["image-ref"];
  const etag = metadata?.["target-etag"];
  const contentType = metadata?.["stored-content-type"];
  const sizeText = metadata?.["stored-size"];
  const size = Number(sizeText);
  if (
    marker.httpMetadata?.contentType !== IMAGE_REFERENCE_TYPE ||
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
  const key =
    kind === "media"
      ? publicationObjectKey("media", digest)
      : `publications/images/sha256/${digest.slice(0, 2)}/${digest}`;
  return { kind, digest, etag, size, contentType, key };
}

type ImageTarget = NonNullable<
  ReturnType<typeof parseContentAddressedImageReference>
>;

export async function matchesContentAddressedImageReferenceBody(
  marker: CloudflareR2Object,
  sourceKey: string,
  readMarker: ReadImageObject,
  digest: string,
) {
  const storedMarker = marker.body ? marker : await readMarker(sourceKey);
  if (
    !storedMarker?.body ||
    storedMarker.size !== marker.size ||
    storedMarker.etag !== marker.etag ||
    storedMarker.version !== marker.version
  ) {
    await storedMarker?.body?.cancel();
    return false;
  }
  const bytes = await new Response(storedMarker.body)
    .arrayBuffer()
    .catch(() => null);
  return (
    bytes !== null && Buffer.from(bytes).equals(Buffer.from(digest, "ascii"))
  );
}

export async function readContentAddressedImageTarget(
  target: ImageTarget,
  readTarget: ReadImageObject,
) {
  const object = await readTarget(target.key);
  const checksum = object?.checksums?.sha256;
  if (
    !object ||
    object.etag !== target.etag ||
    object.size !== target.size ||
    object.httpMetadata?.contentType !== target.contentType ||
    object.customMetadata?.kind !== target.kind ||
    object.customMetadata?.sha256 !== target.digest ||
    (checksum && Buffer.from(checksum).toString("hex") !== target.digest)
  ) {
    await object?.body?.cancel();
    return null;
  }
  return object;
}

export async function readContentAddressedImageBytes(
  target: ImageTarget,
  object: CloudflareR2Object,
) {
  const { body } = object;
  if (!body) return null;
  // S3 targets may carry only writer-supplied checksums in custom metadata.
  const image = await withImageDeadline((signal) =>
    readRasterImage(
      new Response(body),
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
  return image.bytes;
}
