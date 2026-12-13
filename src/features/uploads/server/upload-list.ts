/** List managed uploads and expose public list payload helpers. */
import { uploadConfig } from "@/features/uploads/lib/upload-config";
import { withUserDbContext } from "@/lib/db/prisma";
import {
  managedUploadSelect,
  publicUploadPayload,
  uploadKeyBelongsToUser,
} from "./upload-service-shared";
import { uploadTableWhere } from "./upload-table-filters";

export { publicUploadPayload, uploadKeyBelongsToUser };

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
    const usage = await tx.upload.aggregate({
      where: { userId },
      _sum: { size: true },
      _count: { _all: true },
    });
    const total = Object.values(filters).some(Boolean)
      ? await tx.upload.count({ where })
      : usage._count._all;
    const pendingUsage = await tx.uploadPending.aggregate({
      where: { userId, expiresAt: { gt: now } },
      _sum: { size: true },
    });

    const usedBytes = (usage._sum.size ?? 0) + (pendingUsage._sum.size ?? 0);

    return {
      maxFileSizeBytes: uploadConfig.maxFileSizeBytes,
      quotaBytes: uploadConfig.totalQuotaBytes,
      total,
      hasUploads: usage._count._all > 0,
      uploads: uploads.map(publicUploadPayload),
      usedBytes,
    };
  });
}
