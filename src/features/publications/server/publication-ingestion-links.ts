import type { Prisma } from "@/generated/prisma/client";
import type {
  PublicationIngestionBatchRequest,
  PublicationObjectManifest,
} from "@/lib/api/schemas/request-publication-ingestion-schemas";
import {
  PublicationIngestionBadRequestError,
  type PublicationIngestionItemResult,
} from "./publication-ingestion-errors";
import { publicationObjectKey } from "./publication-ingestion-keys";

type PublicationItem = Extract<
  PublicationIngestionBatchRequest["items"][number],
  { tombstone: false }
>;
export type PendingPublicationLinks = {
  revisionId: string;
  item: PublicationItem;
  unchanged?: PublicationIngestionItemResult;
};

function objectIdentity(
  object: Pick<PublicationObjectManifest, "kind" | "sha256">,
) {
  return `${object.kind}:${object.sha256}`;
}

/** Register only items accepted by the sequential revision decisions. The first
 * accepted manifest wins MIME aliases; bytes and per-revision metadata stay immutable. */
export async function flushPublicationLinks(
  tx: Prisma.TransactionClient,
  batchId: string,
  links: PendingPublicationLinks[],
) {
  const manifests = new Map<string, PublicationObjectManifest>();
  // An unchanged revision already matched its stored image URLs, metadata and
  // object links. It still needs batch-level object claims for upload retries.
  const newLinks = links.filter(({ unchanged }) => !unchanged);
  for (const { item } of links) {
    const seen = new Set<string>();
    for (const manifest of item.objects) {
      const key = objectIdentity(manifest);
      if (seen.has(key)) {
        throw new PublicationIngestionBadRequestError(
          `Duplicate object manifest: ${key}`,
        );
      }
      seen.add(key);
      const previous = manifests.get(key);
      if (previous && previous.size !== manifest.size) {
        throw new PublicationIngestionBadRequestError(
          `Object manifest does not match ${manifest.kind}/${manifest.sha256}`,
        );
      }
      if (!previous) manifests.set(key, manifest);
    }
  }

  if (manifests.size > 0) {
    await tx.publicationObject.createMany({
      data: [...manifests.values()].map((manifest) => ({
        kind: manifest.kind,
        sha256: manifest.sha256,
        size: manifest.size,
        contentType: manifest.contentType,
        r2Key: publicationObjectKey(manifest.kind, manifest.sha256),
      })),
      skipDuplicates: true,
    });
    // Read canonical rows after insertion, including a concurrent first
    // writer's MIME and actual byte-verification state.
    const storedObjects = await tx.publicationObject.findMany({
      where: {
        OR: [...manifests.values()].map(({ kind, sha256 }) => ({
          kind,
          sha256,
        })),
      },
      select: {
        id: true,
        kind: true,
        sha256: true,
        size: true,
        contentType: true,
        r2Key: true,
        status: true,
      },
    });
    const objects = new Map(
      storedObjects.map((object) => [objectIdentity(object), object]),
    );
    for (const [key, manifest] of manifests) {
      const object = objects.get(key);
      if (
        !object ||
        object.r2Key !== publicationObjectKey(manifest.kind, manifest.sha256) ||
        object.size !== manifest.size
      ) {
        throw new PublicationIngestionBadRequestError(
          `Object manifest does not match ${manifest.kind}/${manifest.sha256}`,
        );
      }
    }
    await tx.ingestionBatchObject.createMany({
      data: storedObjects.map((object) => ({
        batchId,
        objectId: object.id,
        expectedSha256: object.sha256,
        expectedSize: object.size,
        expectedContentType: object.contentType,
      })),
      skipDuplicates: true,
    });
    if (newLinks.length) {
      await tx.publicationObjectLink.createMany({
        data: newLinks.flatMap(({ revisionId, item }) =>
          item.objects.map((manifest) => {
            const object = objects.get(objectIdentity(manifest));
            if (!object)
              throw new PublicationIngestionBadRequestError(
                `Object manifest does not match ${manifest.kind}/${manifest.sha256}`,
              );
            return {
              revisionId,
              objectId: object.id,
              role: manifest.kind,
              sortOrder: manifest.sortOrder ?? null,
              altText: manifest.altText ?? null,
              filename: manifest.filename ?? null,
              sourceUrl: manifest.sourceUrl ?? null,
            };
          }),
        ),
        skipDuplicates: true,
      });
    }
    for (const { item, unchanged } of links) {
      if (!unchanged) continue;
      const missing = item.objects
        .filter((manifest) => {
          const status = objects.get(objectIdentity(manifest))?.status;
          return status !== "linked" && status !== "verified";
        })
        .map(({ kind, sha256 }) => ({ kind, sha256 }));
      if (missing.length > 0) unchanged.objectsNeedingUpload = missing;
    }
  }

  await registerPublicationImages(tx, newLinks);
}

async function registerPublicationImages(
  tx: Prisma.TransactionClient,
  links: PendingPublicationLinks[],
) {
  const images = new Map<string, string>();
  for (const { item } of links) {
    for (const [id, url] of Object.entries(item.imageSources)) {
      if (images.has(id) && images.get(id) !== url) {
        throw new PublicationIngestionBadRequestError(
          `Image source ${id} does not match its stored URL`,
        );
      }
      images.set(id, url);
    }
  }

  if (!images.size) return;

  // A single ingestion request can carry tens of thousands of image links.
  // Keep the bind count independent of the number of URLs and captions.
  const sources = JSON.stringify([...images].map(([id, url]) => ({ id, url })));
  const inserted = await tx.$executeRaw`
    INSERT INTO "PublicationImageSource" ("id", "url", "updatedAt")
    SELECT id, url, ${new Date()}
    FROM jsonb_to_recordset(${sources}::jsonb) AS incoming(id text, url text)
    ON CONFLICT ("id") DO NOTHING
  `;
  // A skipped row could be a concurrent insertion with a conflicting URL.
  if (inserted !== images.size) {
    const [conflict] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT stored.id FROM "PublicationImageSource" AS stored
      JOIN jsonb_to_recordset(${sources}::jsonb) AS incoming(id text, url text) USING (id)
      WHERE stored.url <> incoming.url
      LIMIT 1
    `;
    if (conflict) {
      throw new PublicationIngestionBadRequestError(
        `Image source ${conflict.id} does not match its stored URL`,
      );
    }
  }
  const refs = links.flatMap(({ revisionId, item }) =>
    Object.keys(item.imageSources).map((imageSourceId) => ({
      ...item.imageMetadata?.[imageSourceId],
      revisionId,
      imageSourceId,
    })),
  );
  await tx.$executeRaw`
    INSERT INTO "PublicationRevisionImageSource" ("revisionId", "imageSourceId", "altText", "title", "caption")
    SELECT "revisionId", "imageSourceId", "altText", title, caption
    FROM jsonb_to_recordset(${JSON.stringify(refs)}::jsonb)
      AS link("revisionId" text, "imageSourceId" text, "altText" text, title text, caption text)
    ON CONFLICT ("revisionId", "imageSourceId") DO NOTHING
  `;
}
