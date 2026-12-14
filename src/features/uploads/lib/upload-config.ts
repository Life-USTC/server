import { getUploadEnv } from "@/lib/ports/env";
import { MAX_FILE_SIZE_BYTES } from "./upload-utils";

const DEFAULT_UPLOAD_QUOTA_MB = 1024;

const quotaMb = getUploadEnv().UPLOAD_TOTAL_QUOTA_MB ?? DEFAULT_UPLOAD_QUOTA_MB;

export const uploadConfig = {
  maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
  totalQuotaBytes: quotaMb * 1024 * 1024,
};
