import {
  PUBLICATION_SINGLE_UPLOAD_MAX_BYTES,
  publicationObjectMaxBytes,
} from "@/features/publications/lib/publication-ingestion-limits";
import type {
  PublicationObjectPlanRequest,
  PublicationObjectUploadParams,
} from "@/lib/api/schemas/request-publication-ingestion-schemas";
import type { PublicationIngestionServicePrincipal } from "@/lib/auth/service-principal";
import { prisma } from "@/lib/db/prisma";
import { getCloudflareR2PublicationsBucket } from "@/lib/ports/runtime";
import { IMAGE_REFERENCE_TYPE } from "./publication-image-target";
import {
  publicationObjectKey,
  publicationPrincipalKey,
  publicationTextHash,
} from "./publication-ingestion-keys";
import { readPublicationMediaImageReference } from "./publication-media-image-reference";
import {
  PublicationChunkError,
  parsePublicationChunk,
  publicationStreamChecksum,
  uploadPublicationChunk,
} from "./publication-object-chunks";

const OBJECT_OPERATION_CONCURRENCY = 8;

export class PublicationObjectBadRequestError extends Error {
  readonly code = "publication_object_bad_request";
}

export class PublicationObjectStorageUnavailableError extends Error {
  readonly code = "publication_object_storage_unavailable";
}

export class PublicationObjectNotFoundError extends Error {
  readonly code = "publication_object_not_found";
}

type ObjectKind = PublicationObjectPlanRequest["objects"][number]["kind"];

function requiredHeaders(input: { contentType: string }) {
  return {
    "Content-Type": input.contentType,
  };
}

function requirePublicationBucket() {
  const bucket = getCloudflareR2PublicationsBucket();
  if (!bucket) {
    throw new PublicationObjectStorageUnavailableError(
      "R2_PUBLICATIONS binding is required",
    );
  }
  return bucket;
}

function hexDigest(value: ArrayBuffer) {
  return Array.from(new Uint8Array(value), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function verifyR2Object(input: {
  contentType: string;
  kind: ObjectKind;
  r2Key: string;
  sha256: string;
  size: number;
}) {
  const bucket = requirePublicationBucket();
  const object = await bucket.head(input.r2Key);
  if (!object) return { ok: false as const, reason: "object is missing" };
  if (
    input.kind === "media" &&
    object.httpMetadata?.contentType === IMAGE_REFERENCE_TYPE
  ) {
    return (await readPublicationMediaImageReference(bucket, object, input))
      ? { ok: true as const }
      : {
          ok: false as const,
          reason: "media image reference does not match manifest",
        };
  }
  if (object.size !== input.size) {
    return {
      ok: false as const,
      reason: "object size does not match manifest",
    };
  }
  if (object.httpMetadata?.contentType !== input.contentType) {
    return {
      ok: false as const,
      reason: "object content type does not match manifest",
    };
  }
  const metadata = object.customMetadata ?? {};
  if (
    (metadata.sha256 ?? metadata["x-amz-meta-sha256"]) !== input.sha256 ||
    (metadata.kind ?? metadata["x-amz-meta-kind"]) !== input.kind
  ) {
    return {
      ok: false as const,
      reason: "object metadata does not match manifest",
    };
  }
  const checksum = object.checksums?.sha256;
  if (checksum) {
    if (hexDigest(checksum) !== input.sha256) {
      return {
        ok: false as const,
        reason: "object checksum does not match manifest",
      };
    }
    return { ok: true as const };
  }
  // R2 ETags and client-supplied metadata are not content hashes. When the
  // provider does not expose a SHA-256 checksum, hash the actual bytes in
  // bounded memory, including for objects larger than the Worker heap.
  const body = await bucket.get(input.r2Key);
  if (!body) return { ok: false as const, reason: "object is missing" };
  const digest = await publicationStreamChecksum(body.body, input.size);
  if (digest !== input.sha256) {
    return {
      ok: false as const,
      reason: "object content does not match manifest",
    };
  }
  return { ok: true as const };
}

async function mapWithConcurrency<T, R>(
  values: readonly T[],
  concurrency: number,
  mapper: (value: T, index: number) => Promise<R>,
) {
  const results = new Array<R>(values.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= values.length) return;
      results[index] = await mapper(values[index], index);
    }
  }

  const workerCount = Math.min(concurrency, values.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

async function findOwnedBatchClaims(
  principal: PublicationIngestionServicePrincipal,
  batchId: string,
  requestedObjects: PublicationObjectPlanRequest["objects"],
) {
  const hashesByKind = new Map<ObjectKind, string[]>();
  for (const { kind, sha256 } of requestedObjects) {
    const hashes = hashesByKind.get(kind) ?? [];
    hashes.push(sha256);
    hashesByKind.set(kind, hashes);
  }
  const principalKey = publicationPrincipalKey(principal);
  const batch = await prisma.ingestionBatch.findUnique({
    where: { principalKey_batchId: { principalKey, batchId } },
    // A batch receipt and its unrelated claims can be much larger than the
    // requested plan. Keep ownership in the parent lookup, then load only
    // the matching manifests; group hashes to bound the predicate by kind.
    select: {
      objects: {
        where: {
          object: {
            is: {
              OR: [...hashesByKind].map(([kind, hashes]) => ({
                kind,
                sha256: { in: hashes },
              })),
            },
          },
        },
        select: {
          expectedContentType: true,
          expectedSha256: true,
          expectedSize: true,
          object: {
            select: {
              id: true,
              kind: true,
              sha256: true,
              r2Key: true,
              status: true,
            },
          },
        },
      },
    },
  });
  if (!batch)
    throw new PublicationObjectNotFoundError("Ingestion batch not found");

  const claims = new Map<string, (typeof batch.objects)[number]>();
  for (const claim of batch.objects) {
    claims.set(`${claim.object.kind}:${claim.object.sha256}`, claim);
  }
  return claims;
}

async function findOwnedBatchObject(
  principal: PublicationIngestionServicePrincipal,
  batchId: string,
  kind: ObjectKind,
  sha256: string,
) {
  const principalKey = publicationPrincipalKey(principal);
  const claim = await prisma.ingestionBatchObject.findFirst({
    where: {
      batch: { is: { principalKey, batchId } },
      object: { is: { kind, sha256 } },
    },
    include: { object: true },
  });

  if (!claim) {
    const batch = await prisma.ingestionBatch.findUnique({
      where: { principalKey_batchId: { principalKey, batchId } },
      select: { id: true },
    });
    if (!batch)
      throw new PublicationObjectNotFoundError("Ingestion batch not found");
    throw new PublicationObjectNotFoundError("Object is not in this batch");
  }
  if (claim.object.r2Key !== publicationObjectKey(kind, sha256)) {
    throw new PublicationObjectBadRequestError(
      "Stored object key does not match its content address",
    );
  }
  return claim;
}

export async function planPublicationObjects(input: {
  origin: string;
  payload: PublicationObjectPlanRequest;
  principal: PublicationIngestionServicePrincipal;
}) {
  const { payload } = input;
  const seen = new Set<string>();
  for (const requested of payload.objects) {
    const lookupKey = `${requested.kind}:${requested.sha256}`;
    if (seen.has(lookupKey)) {
      throw new PublicationObjectBadRequestError(
        `Duplicate object: ${lookupKey}`,
      );
    }
    seen.add(lookupKey);
  }

  const claims = await findOwnedBatchClaims(
    input.principal,
    payload.batchId,
    payload.objects,
  );
  const requestedObjects = payload.objects.map((requested) => {
    const lookupKey = `${requested.kind}:${requested.sha256}`;
    const claim = claims.get(lookupKey);
    if (!claim)
      throw new PublicationObjectNotFoundError("Object is not in this batch");
    if (
      claim.object.r2Key !==
      publicationObjectKey(requested.kind, requested.sha256)
    ) {
      throw new PublicationObjectBadRequestError(
        "Stored object key does not match its content address",
      );
    }
    return { requested, claim };
  });

  const planned = await mapWithConcurrency(
    requestedObjects,
    OBJECT_OPERATION_CONCURRENCY,
    async ({ claim }) => {
      const object = claim.object;
      const headers = requiredHeaders({
        contentType: claim.expectedContentType,
      });
      // "verified" and "linked" are the public object statuses (see
      // publication-public-read-service.ts). A row only reaches them after
      // strict byte verification, and the manifest is content-addressed with
      // its size pinned at registration, so the plan trusts the DB row and
      // skips the R2 head. If the object is deleted or replaced out-of-band,
      // the plan reports already_present until a public read surfaces it.
      if (object.status === "linked" || object.status === "verified") {
        return {
          objectId: object.id,
          storageStatus: "linked" as const,
          response: {
            kind: object.kind,
            sha256: object.sha256,
            r2Key: object.r2Key,
            status: "already_present" as const,
            uploadUrl: null,
            requiredHeaders: headers,
          },
        };
      }
      const verified = await verifyR2Object({
        contentType: claim.expectedContentType,
        kind: object.kind,
        r2Key: object.r2Key,
        sha256: claim.expectedSha256,
        size: claim.expectedSize,
      });
      if (verified.ok) {
        return {
          objectId: object.id,
          storageStatus: "verified" as const,
          response: {
            kind: object.kind,
            sha256: object.sha256,
            r2Key: object.r2Key,
            status: "already_present" as const,
            uploadUrl: null,
            requiredHeaders: headers,
          },
        };
      }
      const uploadUrl = new URL(
        `/api/ingestion/publications/objects/${encodeURIComponent(payload.batchId)}/${object.kind}/${object.sha256}`,
        input.origin,
      );
      return {
        objectId: object.id,
        storageStatus: "pending" as const,
        response: {
          kind: object.kind,
          sha256: object.sha256,
          r2Key: object.r2Key,
          status: "upload_required" as const,
          uploadUrl: uploadUrl.toString(),
          requiredHeaders: headers,
        },
      };
    },
  );

  const verifiedIds = planned
    .filter((item) => item.storageStatus === "verified")
    .map((item) => item.objectId);
  const pendingIds = planned
    .filter((item) => item.storageStatus === "pending")
    .map((item) => item.objectId);
  const verifiedAt = new Date();

  if (verifiedIds.length > 0) {
    await prisma.publicationObject.updateMany({
      where: { id: { in: verifiedIds } },
      data: { status: "linked", verifiedAt, lastError: null },
    });
  }
  if (pendingIds.length > 0) {
    await prisma.publicationObject.updateMany({
      // Another upload can finish after the R2 check. Reset only unfinished
      // objects that need a state change, preserving any verified bytes.
      where: {
        id: { in: pendingIds },
        OR: [
          { status: { in: ["uploaded", "failed"] } },
          { status: "pending", lastError: { not: null } },
        ],
      },
      data: { status: "pending", lastError: null },
    });
  }

  return {
    batchId: payload.batchId,
    objects: planned.map((item) => item.response),
  };
}

export async function uploadPublicationObject(input: {
  body: ReadableStream<Uint8Array>;
  contentType: string | null;
  contentRange?: string | null;
  chunkSha256?: string | null;
  payload: PublicationObjectUploadParams;
  principal: PublicationIngestionServicePrincipal;
  size: number;
}) {
  const { payload } = input;
  const claim = await findOwnedBatchObject(
    input.principal,
    payload.batchId,
    payload.kind,
    payload.sha256,
  );
  const object = claim.object;
  if (input.contentType !== claim.expectedContentType) {
    throw new PublicationObjectBadRequestError(
      "object content type does not match manifest",
    );
  }
  const stored = {
    contentType: claim.expectedContentType,
    kind: object.kind,
    r2Key: object.r2Key,
    sha256: claim.expectedSha256,
    size: claim.expectedSize,
  };
  const receipt = {
    batchId: payload.batchId,
    kind: object.kind,
    sha256: object.sha256,
  };
  if (stored.size > publicationObjectMaxBytes(stored.kind)) {
    throw new PublicationObjectBadRequestError(
      "object exceeds the upload limit",
    );
  }
  if (stored.size > PUBLICATION_SINGLE_UPLOAD_MAX_BYTES) {
    if (stored.kind !== "asset" && stored.kind !== "media") {
      throw new PublicationObjectBadRequestError(
        "object kind does not support chunks",
      );
    }
    let cleanup: (() => Promise<void>) | null;
    try {
      const chunk = parsePublicationChunk({
        contentRange: input.contentRange,
        chunkSha256: input.chunkSha256,
        size: input.size,
        objectSize: stored.size,
      });
      cleanup = await uploadPublicationChunk({
        bucket: requirePublicationBucket(),
        scope: publicationTextHash(
          JSON.stringify([
            publicationPrincipalKey(input.principal),
            payload.batchId,
            stored.kind,
            stored.sha256,
          ]),
        ),
        body: input.body,
        object: { ...stored, kind: stored.kind },
        chunk,
        alreadyLinked:
          object.status === "linked" || object.status === "verified",
        verifyFinal: async () => (await verifyR2Object(stored)).ok,
      });
      if (!cleanup) {
        return {
          ...receipt,
          kind: stored.kind,
          status: "partial" as const,
          nextOffset: chunk.nextOffset,
        };
      }
    } catch (error) {
      if (error instanceof PublicationChunkError) {
        throw new PublicationObjectBadRequestError(error.message);
      }
      throw new PublicationObjectStorageUnavailableError(
        "R2 publication object chunk upload failed",
      );
    }
    const verified = await verifyR2Object(stored);
    if (!verified.ok) {
      throw new PublicationObjectBadRequestError(verified.reason);
    }
    await markPublicationObjectLinked(object.id);
    await cleanup().catch(() =>
      console.warn("Could not remove publication object upload chunks"),
    );
    return { ...receipt, status: "linked" as const };
  }

  if (input.contentRange != null || input.chunkSha256 != null) {
    throw new PublicationObjectBadRequestError(
      "Chunk headers are only accepted for large publication objects",
    );
  }
  if (input.size !== claim.expectedSize) {
    throw new PublicationObjectBadRequestError(
      "object size does not match manifest",
    );
  }
  const bucket = requirePublicationBucket();
  try {
    await bucket.put(object.r2Key, input.body, {
      customMetadata: {
        kind: object.kind,
        sha256: claim.expectedSha256,
      },
      httpMetadata: { contentType: claim.expectedContentType },
      sha256: claim.expectedSha256,
    });
  } catch {
    throw new PublicationObjectStorageUnavailableError(
      "R2 publication object upload failed",
    );
  }
  const verified = await verifyR2Object(stored);
  if (!verified.ok) {
    await prisma.publicationObject.update({
      where: { id: object.id },
      data: { status: "failed", lastError: verified.reason },
    });
    throw new PublicationObjectBadRequestError(verified.reason);
  }
  await markPublicationObjectLinked(object.id);
  return { ...receipt, status: "linked" as const };
}

async function markPublicationObjectLinked(id: string) {
  await prisma.publicationObject.update({
    where: { id },
    data: {
      status: "linked",
      verifiedAt: new Date(),
      lastError: null,
    },
  });
}
