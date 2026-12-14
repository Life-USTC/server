/** Create pending upload sessions and reserve quota. */
import { uploadConfig } from "@/features/uploads/lib/upload-config";
import {
  readUploadUsage,
  runOwnedUploadSerializableTransaction,
  UploadError,
} from "@/features/uploads/server/upload-quota";
import { UploadPendingPhase } from "@/generated/prisma/client";
import { buildUploadKey } from "@/lib/storage/upload-key";
import {
  deleteExpiredPendingUploads,
  requireActiveUploadWriter,
} from "./upload-service-shared";

const MAX_UPLOAD_EXPIRES_SECONDS = 300;

type UploadCreateInput = {
  contentType: string;
  filename: string;
  size: number;
};

async function createUploadSession(input: {
  origin: string;
  upload: UploadCreateInput;
  userId: string;
}) {
  const key = buildUploadKey(input.userId);
  const reservation = await runOwnedUploadSerializableTransaction(
    input.userId,
    async (tx) => {
      const now = new Date();
      await deleteExpiredPendingUploads(tx, input.userId, now);
      const { usedBytes } = await readUploadUsage(tx, input.userId, now);
      // Even a rejected reservation should commit its bounded cleanup.
      if (usedBytes + input.upload.size > uploadConfig.totalQuotaBytes)
        return null;

      await tx.uploadPending.create({
        data: {
          attemptId: crypto.randomUUID(),
          contentType: input.upload.contentType,
          expiresAt: new Date(
            now.getTime() + MAX_UPLOAD_EXPIRES_SECONDS * 1000,
          ),
          filename: input.upload.filename,
          key,
          phase: UploadPendingPhase.reserved,
          size: input.upload.size,
          userId: input.userId,
        },
      });

      return { usedBytes };
    },
    "Failed to reserve upload quota",
  );

  if (!reservation) throw new UploadError("Quota exceeded");

  const uploadUrl = new URL("/api/workspace/uploads/object", input.origin);
  uploadUrl.searchParams.set("key", key);

  return {
    key,
    url: uploadUrl.toString(),
    maxFileSizeBytes: uploadConfig.maxFileSizeBytes,
    quotaBytes: uploadConfig.totalQuotaBytes,
    usedBytes: reservation.usedBytes,
  };
}

export async function createOwnedUploadSession(input: {
  origin: string;
  upload: UploadCreateInput;
  userId: string;
}) {
  const writer = await requireActiveUploadWriter(input.userId);
  if (!writer.ok) return writer;

  return {
    ok: true as const,
    session: await createUploadSession(input),
  };
}
