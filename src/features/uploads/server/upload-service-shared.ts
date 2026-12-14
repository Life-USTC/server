/** Shared upload-service helpers, types, and constants. */
import { uploadConfig } from "@/features/uploads/lib/upload-config";
import { normalizeContentType } from "@/features/uploads/lib/upload-utils";
import {
  readUploadUsage,
  UploadError,
} from "@/features/uploads/server/upload-quota";
import { type Prisma, UploadPendingPhase } from "@/generated/prisma/client";
import {
  type AuditLogParams,
  writeAuditLog,
} from "@/lib/audit/write-audit-log";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { logAppEvent } from "@/lib/log/app-logger";
import {
  deleteStorageObject,
  headStorageObject,
} from "@/lib/storage/r2-object";

const EXPIRED_PENDING_UPLOAD_CLEANUP_BATCH_SIZE = 25;

export const managedUploadSelect = {
  id: true,
  key: true,
  filename: true,
  size: true,
  createdAt: true,
} as const;

type PublicUpload = {
  createdAt: Date | string;
  filename: string;
  id: string;
  key: string;
  size: number;
};

export type DownloadableUpload = {
  contentType: string | null;
  filename: string;
  key: string;
  userId: string;
};

export type UploadAuditContext = Pick<
  AuditLogParams,
  | "channel"
  | "ipAddress"
  | "oauthClientId"
  | "oauthGrantId"
  | "requestId"
  | "sessionId"
  | "subjectUserId"
  | "userAgent"
> & { source?: "graphql" | "mcp" };

export function publicUploadPayload(upload: PublicUpload) {
  return {
    id: upload.id,
    key: upload.key,
    filename: upload.filename,
    size: upload.size,
    createdAt: upload.createdAt,
  };
}

export function uploadKeyBelongsToUser(key: string, userId: string) {
  return key.startsWith(`uploads/${userId}/`);
}

export function uploadUsagePayload(upload: PublicUpload, usedBytes: number) {
  return {
    upload: publicUploadPayload(upload),
    usedBytes,
    quotaBytes: uploadConfig.totalQuotaBytes,
  };
}

export async function requireActiveUploadWriter(userId: string) {
  const viewer = await getViewerContext({ includeAdmin: true, userId });
  if (!viewer.isAuthenticated) {
    return { ok: false as const, error: "forbidden" as const };
  }
  if (viewer.isSuspended) {
    return {
      ok: false as const,
      error: "suspended" as const,
      reason: viewer.suspensionReason,
    };
  }
  return { ok: true as const };
}

export async function deleteUploadStorageObject(upload: {
  key: string;
  size: number;
}) {
  try {
    await deleteStorageObject(upload.key);
    return true;
  } catch (error) {
    try {
      const head = await headStorageObject(upload.key);
      if (upload.size > 0 && head.size <= 0) {
        return true;
      }
    } catch {
      // Preserve the upload record if storage state cannot be confirmed.
    }

    logAppEvent(
      "error",
      "R2 object deletion failed; upload record preserved",
      { source: "upload" },
      error,
    );
    return false;
  }
}

export async function writeUploadDeleteAuditLog({
  audit,
  client,
  upload,
  userId,
}: {
  audit?: UploadAuditContext;
  client: NonNullable<Parameters<typeof writeAuditLog>[1]>;
  upload: { id: string; key: string; size: number };
  userId: string;
}) {
  const { source, ...attribution } = audit ?? {};
  await writeAuditLog(
    {
      action: "upload_delete",
      ...attribution,
      userId,
      subjectUserId: attribution.subjectUserId ?? userId,
      targetId: upload.id,
      targetType: "upload",
      metadata: {
        size: upload.size,
        ...(source ? { source } : {}),
      },
    },
    client,
  );
}

export async function deleteExpiredPendingUploads(
  uploadPrisma: Prisma.TransactionClient,
  userId: string,
  now: Date,
  excludeKey?: string,
) {
  const eligible = {
    userId,
    expiresAt: { lt: now },
    phase: { in: [UploadPendingPhase.reserved, UploadPendingPhase.uploaded] },
    OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lt: now } }],
    ...(excludeKey ? { NOT: { key: excludeKey } } : {}),
  } satisfies Prisma.UploadPendingWhereInput;
  const expiredUploads = await uploadPrisma.uploadPending.findMany({
    where: eligible,
    orderBy: [{ expiresAt: "asc" }, { key: "asc" }],
    select: { key: true },
    take: EXPIRED_PENDING_UPLOAD_CLEANUP_BATCH_SIZE,
  });
  if (expiredUploads.length === 0) return;

  await uploadPrisma.uploadPending.deleteMany({
    where: {
      ...eligible,
      key: { in: expiredUploads.map(({ key }) => key) },
    },
  });
}

export async function deletePendingUpload(
  uploadPrisma: Prisma.TransactionClient,
  key: string,
  userId: string,
) {
  await uploadPrisma.uploadPending.deleteMany({
    where: { key, userId },
  });
}

export async function findExistingUploadUsagePayload(
  uploadPrisma: Prisma.TransactionClient,
  key: string,
  userId: string,
  now: Date,
) {
  const existing = await uploadPrisma.upload.findUnique({
    where: { key },
  });
  if (!existing) return null;
  if (existing.userId !== userId) {
    throw new UploadError("Upload session expired");
  }

  await deletePendingUpload(uploadPrisma, key, userId);
  const { usedBytes } = await readUploadUsage(uploadPrisma, userId, now);
  return uploadUsagePayload(existing, usedBytes || existing.size);
}

export async function validateUploadedObject(input: {
  contentType?: string | null;
  key: string;
}) {
  const head = await headStorageObject(input.key);

  const size = head.size;
  if (!size || size <= 0) {
    throw new UploadError("Uploaded object missing");
  }

  if (size > uploadConfig.maxFileSizeBytes) {
    throw new UploadError("File too large");
  }

  return {
    contentType: normalizeContentType(input.contentType) ?? head.contentType,
    size,
  };
}
