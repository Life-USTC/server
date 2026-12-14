import { uploadConfig } from "@/features/uploads/lib/upload-config";
import { withUserDbContext } from "@/lib/db/prisma";
import { readUploadUsage } from "./upload-quota";
import {
  managedUploadSelect,
  publicUploadPayload,
} from "./upload-service-shared";
import { uploadTableWhere } from "./upload-table-filters";

export async function listUploads(
  userId: string,
  pagination: { pageSize: number; skip: number },
  filters: Record<string, string> = {},
) {
  const now = new Date();
  const where = uploadTableWhere(userId, filters);
  return withUserDbContext(userId, async (tx) => {
    const uploads = await tx.upload.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: pagination.skip,
      take: pagination.pageSize,
      select: managedUploadSelect,
    });
    const { count, usedBytes } = await readUploadUsage(tx, userId, now);
    const total = Object.values(filters).some(Boolean)
      ? await tx.upload.count({ where })
      : count;
    return {
      maxFileSizeBytes: uploadConfig.maxFileSizeBytes,
      quotaBytes: uploadConfig.totalQuotaBytes,
      total,
      hasUploads: count > 0,
      uploads: uploads.map(publicUploadPayload),
      usedBytes,
    };
  });
}
