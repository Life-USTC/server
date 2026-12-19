/** Create pending upload sessions and reserve quota. */
import { uploadConfig } from "@/features/uploads/lib/upload-config";
import {
  runOwnedUploadSerializableTransaction,
  UploadError,
} from "@/features/uploads/server/upload-quota";
import { buildUploadKey } from "@/lib/storage/upload-key";
import { requireActiveUploadWriter } from "./upload-service-shared";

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
  const [reservation] = await runOwnedUploadSerializableTransaction(
    input.userId,
    (tx) => tx.$queryRaw<Array<{ usedBytes: bigint | null }>>`
      SELECT public.reserve_upload(
        ${key}::text, ${input.upload.filename}::text, ${input.upload.contentType}::text,
        ${input.upload.size}::integer, ${uploadConfig.totalQuotaBytes}::bigint
      ) AS "usedBytes"
    `,
    "Failed to reserve upload quota",
  );
  if (reservation.usedBytes === null) throw new UploadError("Quota exceeded");

  const uploadUrl = new URL("/api/workspace/uploads/object", input.origin);
  uploadUrl.searchParams.set("key", key);

  return {
    key,
    url: uploadUrl.toString(),
    maxFileSizeBytes: uploadConfig.maxFileSizeBytes,
    quotaBytes: uploadConfig.totalQuotaBytes,
    usedBytes: Number(reservation.usedBytes),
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
