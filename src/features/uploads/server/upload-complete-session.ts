/** Finalize pending uploads into durable upload records. */
import { uploadConfig } from "@/features/uploads/lib/upload-config";
import {
  readUploadUsedBytes,
  runOwnedUploadSerializableTransaction,
  UploadError,
} from "@/features/uploads/server/upload-quota";
import { UploadPendingPhase } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import {
  claimUploadCompletionLease,
  releaseUploadCompletionLease,
  UPLOAD_COMPLETION_LEASE_SECONDS,
} from "./upload-completion-lease";
import {
  deletePendingUpload,
  findExistingUploadUsagePayload,
  requireActiveUploadWriter,
  uploadKeyBelongsToUser,
  uploadUsagePayload,
  validateUploadedObject,
} from "./upload-service-shared";

type UploadCompleteInput = {
  contentType?: string | null;
  filename: string;
  key: string;
};

type UploadCompletionResult =
  | { ok: true; payload: ReturnType<typeof uploadUsagePayload> }
  | { ok: false; code: "Quota exceeded" | "Upload session expired" };

async function completeUploadSession(
  userId: string,
  input: UploadCompleteInput,
) {
  if (!uploadKeyBelongsToUser(input.key, userId)) {
    throw new UploadError("Upload session expired");
  }

  const claim = await withUserDbContext(userId, async (tx) => {
    const now = new Date();
    await tx.$executeRaw`
      SELECT public.prune_own_upload_reservations(${now}::timestamp, ${input.key}::text)
    `;
    const completed = await findExistingUploadUsagePayload(
      tx,
      input.key,
      userId,
      now,
    );
    if (completed) return { completed };

    const attemptId = await claimUploadCompletionLease(tx, userId, input.key);
    if (attemptId) return { attemptId };

    // A concurrent completion can commit while the claim waits for its row.
    return {
      completed: await findExistingUploadUsagePayload(
        tx,
        input.key,
        userId,
        new Date(),
      ),
    };
  });
  if (claim.completed) return claim.completed;
  const { attemptId } = claim;
  if (!attemptId) throw new UploadError("Upload session expired");

  try {
    const uploadedObject = await validateUploadedObject(input);

    const reservation = await runOwnedUploadSerializableTransaction(
      userId,
      async (tx): Promise<UploadCompletionResult> => {
        const completed = await findExistingUploadUsagePayload(
          tx,
          input.key,
          userId,
          new Date(),
        );
        if (completed) return { ok: true, payload: completed };

        const transactionNow = new Date();
        // Lock the exact claim before checking quota. Cleanup or a replacement
        // completion may have acquired an expired lease while HEAD was in flight.
        const completing = await tx.uploadPending.updateMany({
          where: {
            attemptId,
            key: input.key,
            userId,
            phase: UploadPendingPhase.completing,
            expiresAt: { gt: transactionNow },
            leaseExpiresAt: { gt: transactionNow },
          },
          data: {
            leaseExpiresAt: new Date(
              transactionNow.getTime() + UPLOAD_COMPLETION_LEASE_SECONDS * 1000,
            ),
          },
        });
        if (completing.count === 0) {
          return {
            ok: false,
            code: "Upload session expired",
          };
        }

        const usedBytes = await readUploadUsedBytes(
          tx,
          transactionNow,
          input.key,
        );
        if (usedBytes + uploadedObject.size > uploadConfig.totalQuotaBytes) {
          await tx.uploadPending.updateMany({
            where: {
              key: input.key,
              userId,
              expiresAt: { gte: transactionNow },
            },
            data: { expiresAt: new Date(transactionNow.getTime() - 1) },
          });
          return {
            ok: false,
            code: "Quota exceeded",
          };
        }

        const upload = await tx.upload.create({
          data: {
            contentType: uploadedObject.contentType,
            filename: input.filename,
            key: input.key,
            size: uploadedObject.size,
            userId,
          },
        });

        await deletePendingUpload(tx, input.key, userId);

        return {
          ok: true,
          payload: uploadUsagePayload(upload, usedBytes + uploadedObject.size),
        };
      },
      "Failed to finalize upload quota",
    );

    if (!reservation.ok) {
      throw new UploadError(reservation.code);
    }

    return reservation.payload;
  } catch (error) {
    // A database outage may also prevent release. The expiring, fenced lease
    // then permits a later completion retry or the storage cleanup worker.
    await releaseUploadCompletionLease(userId, input.key, attemptId).catch(
      () => {},
    );
    throw error;
  }
}

export async function completeOwnedUploadSession(
  userId: string,
  input: UploadCompleteInput,
) {
  const writer = await requireActiveUploadWriter(userId);
  if (!writer.ok) return writer;
  if (!uploadKeyBelongsToUser(input.key, userId)) {
    return { ok: false as const, error: "forbidden" as const };
  }

  return {
    ok: true as const,
    completion: await completeUploadSession(userId, input),
  };
}
