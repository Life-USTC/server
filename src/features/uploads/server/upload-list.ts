import { uploadConfig } from "@/features/uploads/lib/upload-config";
import { Prisma, type Upload } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import { countedPageSql, type PageRow } from "@/lib/db/sql-page";
import { buildPaginatedResponse } from "@/lib/pagination";
import { uploadUsageSql } from "./upload-quota";
import { publicUploadPayload } from "./upload-service-shared";
import { uploadTableFilterSql } from "./upload-table-filters";

type UploadRow = PageRow<
  Pick<Upload, "id" | "key" | "filename" | "size" | "createdAt">
> & {
  hasUploads: boolean;
  usedBytes: bigint;
};
const uploadOrder = Prisma.sql`p."createdAt" DESC, p.id DESC`;

export async function listUploads(
  userId: string,
  pagination: { pageSize: number; skip: number },
  filters: Record<string, string> = {},
) {
  const filter = uploadTableFilterSql(filters);
  const eligible = Prisma.sql`
    SELECT f.id, f.key, f.filename, f.size, f."createdAt"
    FROM "Upload" f
    WHERE f."userId"=${userId} ${filter ? Prisma.sql`AND ${filter}` : Prisma.empty}
  `;
  // Usage always covers the whole owner, including live reservations. For
  // unfiltered lists the same function already counted the completed files.
  const total = filter
    ? Prisma.sql`(SELECT total FROM page_total)`
    : Prisma.sql`usage.file_count`;
  const rows = await withUserDbContext(
    userId,
    (tx) => tx.$queryRaw<UploadRow[]>`
    ${countedPageSql(eligible, uploadOrder, pagination)}
    SELECT p.*, ${total} AS total, usage.file_count > 0 AS "hasUploads",
           usage.used_bytes AS "usedBytes"
    FROM ${uploadUsageSql(new Date())} usage
    LEFT JOIN page_rows p ON true
    ORDER BY ${uploadOrder}
  `,
  );
  return {
    maxFileSizeBytes: uploadConfig.maxFileSizeBytes,
    quotaBytes: uploadConfig.totalQuotaBytes,
    total: Number(rows[0].total),
    hasUploads: rows[0].hasUploads,
    uploads: rows.flatMap((row) =>
      row.id === null ? [] : [publicUploadPayload(row)],
    ),
    usedBytes: Number(rows[0].usedBytes),
  };
}

export async function listUploadPage(
  userId: string,
  { page, pageSize }: { page: number; pageSize: number },
) {
  const { uploads, total, maxFileSizeBytes, quotaBytes, usedBytes } =
    await listUploads(userId, {
      pageSize,
      skip: (page - 1) * pageSize,
    });
  return {
    ...buildPaginatedResponse(uploads, page, pageSize, total),
    meta: { maxFileSizeBytes, quotaBytes, usedBytes },
  };
}
