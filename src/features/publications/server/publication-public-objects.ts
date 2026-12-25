import { publicationMediaRange } from "@/features/publications/lib/publication-media-range";
import type {
  CloudflareR2Bucket,
  CloudflareR2Object,
} from "@/lib/adapters/cloudflare-runtime";
import { prisma } from "@/lib/db/prisma";
import {
  normalizeEtag,
  requestMatchesEtag,
  revalidationOptions,
} from "@/lib/storage/r2-revalidation";
import { publicationDownloadStem } from "./publication-body-render";
import { publicationDownload } from "./publication-download";
import { isContentAddressedImageReference } from "./publication-image-target";
import { publicationObjectKey } from "./publication-ingestion-keys";
import { readPublicationMediaImageReference } from "./publication-media-image-reference";
import {
  readBodyObject,
  readPublicPublicationDetail,
  requirePublicationsBucket,
} from "./publication-public-detail";
import {
  mapPublication,
  PUBLIC_OBJECT_STATUSES,
  type PublicPublicationObjectLink,
} from "./publication-public-projection";
import type { PublicPublicationObject } from "./publication-public-types";
import { publicPublicationSqlPredicates } from "./publication-public-visibility";

export const PUBLICATION_OBJECT_CACHE_HEADERS = {
  // Bytes are immutable, but public eligibility belongs to the current revision.
  // Revalidate in the Worker before returning bytes or an ETag-only response.
  "Cache-Control": "public, no-cache, no-transform",
  "Cloudflare-CDN-Cache-Control": "no-store",
} as const;

type StorageRow = Pick<
  PublicPublicationObjectLink["object"],
  "r2Key" | "size" | "contentType"
> & { downloadStem?: () => Promise<string | undefined> };

// An object may be named differently by each article. A caller selects the
// public article, never the name, and a different article cannot grant access.
async function readPublicationAsset(
  id: string,
  sha256: string,
): Promise<StorageRow | null> {
  if (!id || id.length > 128 || id.includes("\0")) return null;
  const record = await readPublicPublicationDetail(id, "download");
  if (!record) return null;
  const article = mapPublication(record);
  const revision = record.currentRevision;
  if (!article || !revision) return null;
  const asset = article.objects.find(
    (object) => object.kind === "asset" && object.sha256 === sha256,
  );
  if (!asset) return null;
  return {
    r2Key: publicationObjectKey("asset", sha256),
    size: asset.size,
    contentType: asset.contentType,
    downloadStem: () =>
      publicationDownloadStem(
        { ...article, attachmentAliases: revision.attachmentAliases },
        sha256,
        () => readBodyObject(revision, "body_markdown"),
      ),
  };
}

export async function readPublicObject(input: {
  kind: PublicPublicationObject["kind"];
  sha256: string;
}): Promise<StorageRow | undefined> {
  const { publication, revision } = publicPublicationSqlPredicates();
  // Read current visibility even when Hyperdrive query caching is enabled.
  const [record] = await prisma.$queryRaw<StorageRow[]>`
    SELECT o."r2Key", o.size, o."contentType"
    FROM "PublicationObject" o
    WHERE o.kind = ${input.kind}::"PublicationObjectKind"
      AND o.sha256 = ${input.sha256}
      AND o.status = ANY(${[...PUBLIC_OBJECT_STATUSES]}::"PublicationObjectStatus"[])
      AND NOW() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM "PublicationObjectLink" link
        JOIN "PublicationRevision" cr ON cr.id = link."revisionId"
        JOIN "Publication" p ON p.id = cr."publicationId" AND p."currentRevisionId" = cr.id
        WHERE link."objectId" = o.id AND link.role = o.kind
          AND ${publication} AND ${revision}
      )
  `;
  return record;
}

function hasPublicationStorageMetadata(
  object: CloudflareR2Object,
  record: StorageRow,
) {
  return (
    object.size === record.size &&
    (object.httpMetadata?.contentType === undefined ||
      object.httpMetadata.contentType === record.contentType)
  );
}

type PublicationObjectReadInput = {
  request: Request;
  kind: PublicPublicationObject["kind"];
  sha256: string;
};

async function publicationStorageDownload(
  input: PublicationObjectReadInput,
  record: StorageRow,
  stream: ReadableStream<Uint8Array>,
  headers: Headers,
  size: number,
  status: 200 | 206,
) {
  const stem = await record.downloadStem?.().catch(() => undefined);
  const { body, disposition } = await publicationDownload(
    input.kind,
    input.sha256,
    record.contentType,
    stream,
    stem,
  );
  headers.set("Content-Type", record.contentType);
  headers.set("Content-Length", String(size));
  headers.set("Content-Disposition", disposition);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(body, { status, headers });
}

// An undefined response falls back to the ordinary read. It acquires its own
// metadata and validator if the range precondition or object version changes.
async function readPublicationMediaRange(
  input: PublicationObjectReadInput,
  bucket: CloudflareR2Bucket,
  record: StorageRow,
  range: NonNullable<ReturnType<typeof publicationMediaRange>>,
  cacheHeaders: Headers,
): Promise<Response | null | undefined> {
  const metadata = await bucket.head(record.r2Key);
  if (!metadata || !hasPublicationStorageMetadata(metadata, record))
    return null;

  const headers = new Headers(cacheHeaders);
  const etag = metadata.etag ? normalizeEtag(metadata.etag) : "";
  if (etag) headers.set("ETag", etag);
  if (requestMatchesEtag(input.request, etag)) {
    return new Response(null, { status: 304, headers });
  }

  // Only the strong ETag from our full response can be used for If-Range.
  const strongEtag = etag && !etag.startsWith("W/") ? etag : null;
  const ifRange = input.request.headers.get("If-Range");
  if (ifRange !== null && ifRange !== strongEtag) return undefined;

  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${metadata.size}`);
    return new Response(null, { status: 416, headers });
  }
  if (!strongEtag || !metadata.version) return undefined;

  const object = await bucket.get(record.r2Key, {
    onlyIf: new Headers({ "If-Match": strongEtag }),
    range,
  });
  if (!object) return null;
  if (!hasPublicationStorageMetadata(object, record)) {
    await object.body?.cancel();
    return null;
  }
  if (
    !object.body ||
    object.etag !== metadata.etag ||
    object.version !== metadata.version ||
    object.range?.offset !== range.offset ||
    object.range.length !== range.length
  ) {
    await object.body?.cancel();
    return undefined;
  }

  const end = range.offset + range.length - 1;
  headers.set("Content-Range", `bytes ${range.offset}-${end}/${object.size}`);
  return publicationStorageDownload(
    input,
    record,
    object.body,
    headers,
    range.length,
    206,
  );
}

export async function getPublicPublicationObjectResponse(
  input: PublicationObjectReadInput,
) {
  const articleId =
    input.kind === "asset"
      ? new URL(input.request.url).searchParams.get("publication")
      : null;
  const record =
    articleId === null
      ? await readPublicObject(input)
      : await readPublicationAsset(articleId, input.sha256);
  if (
    !record ||
    record.r2Key !== publicationObjectKey(input.kind, input.sha256)
  ) {
    return null;
  }

  const bucket = requirePublicationsBucket();
  const headers = new Headers(PUBLICATION_OBJECT_CACHE_HEADERS);
  if (
    (input.kind === "asset" || input.kind === "media") &&
    /^(?:audio|video)\//.test(record.contentType)
  ) {
    headers.set("Accept-Ranges", "bytes");
    const range =
      input.request.method === "GET" &&
      publicationMediaRange(input.request.headers.get("Range"), record.size);
    if (range) {
      const ranged = await readPublicationMediaRange(
        input,
        bucket,
        record,
        range,
        headers,
      );
      if (ranged !== undefined) return ranged;
    }
  }
  // Validate metadata and return bytes from one R2 version, including on 304s.
  const options = revalidationOptions(input.request);
  const object = options
    ? await bucket.get(record.r2Key, options)
    : await bucket.get(record.r2Key);
  if (!object) return null;
  let etag = object.etag ? normalizeEtag(object.etag) : "";
  let body = object.body;
  let downloadRecord = record;
  if (input.kind === "media" && isContentAddressedImageReference(object)) {
    const image = await readPublicationMediaImageReference(bucket, object, {
      ...record,
      sha256: input.sha256,
    });
    if (!image) return null;
    downloadRecord = { ...record, contentType: image.contentType };
    etag = normalizeEtag(image.etag);
    body = new Response(image.bytes).body ?? undefined;
  } else if (!hasPublicationStorageMetadata(object, record)) {
    await object.body?.cancel();
    return null;
  }

  if (etag) headers.set("ETag", etag);
  if (requestMatchesEtag(input.request, etag)) {
    await body?.cancel();
    return new Response(null, { status: 304, headers });
  }
  if (!body) return null;

  return publicationStorageDownload(
    input,
    downloadRecord,
    body,
    headers,
    record.size,
    200,
  );
}
