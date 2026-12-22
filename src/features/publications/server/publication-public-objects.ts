import { prisma } from "@/lib/db/prisma";
import {
  normalizeEtag,
  requestMatchesEtag,
  revalidationOptions,
} from "@/lib/storage/r2-revalidation";
import { publicationDownloadStem } from "./publication-body-render";
import { publicationDownload } from "./publication-download";
import { publicationObjectKey } from "./publication-ingestion-service";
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

const PUBLICATION_OBJECT_CACHE_HEADERS = {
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

async function readPublicObject(input: {
  kind: PublicPublicationObject["kind"];
  sha256: string;
}): Promise<StorageRow | undefined> {
  const { publication, revision } = publicPublicationSqlPredicates();
  const [record] = await prisma.$queryRaw<StorageRow[]>`
    SELECT o."r2Key", o.size, o."contentType"
    FROM "PublicationObject" o
    WHERE o.kind = ${input.kind}::"PublicationObjectKind"
      AND o.sha256 = ${input.sha256}
      AND o.status = ANY(${[...PUBLIC_OBJECT_STATUSES]}::"PublicationObjectStatus"[])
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

export async function getPublicPublicationObjectResponse(input: {
  request: Request;
  kind: PublicPublicationObject["kind"];
  sha256: string;
}) {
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
  // Validate metadata and return bytes from one R2 version, including on 304s.
  const options = revalidationOptions(input.request);
  const object = options
    ? await bucket.get(record.r2Key, options)
    : await bucket.get(record.r2Key);
  if (!object) return null;
  if (
    object.size !== record.size ||
    (object.httpMetadata?.contentType !== undefined &&
      object.httpMetadata.contentType !== record.contentType)
  ) {
    await object.body?.cancel();
    return null;
  }

  const headers = new Headers(PUBLICATION_OBJECT_CACHE_HEADERS);
  const etag = object.etag ? normalizeEtag(object.etag) : undefined;
  if (etag) headers.set("ETag", etag);
  if (requestMatchesEtag(input.request, etag ?? "")) {
    await object.body?.cancel();
    return new Response(null, { status: 304, headers });
  }
  if (!object.body) return null;

  const stem = await record.downloadStem?.().catch(() => undefined);
  headers.set("Content-Type", record.contentType);
  headers.set("Content-Length", String(object.size));
  const { body, disposition } = await publicationDownload(
    input.kind,
    input.sha256,
    record.contentType,
    object.body,
    stem,
  );
  headers.set("Content-Disposition", disposition);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(body, { headers });
}
