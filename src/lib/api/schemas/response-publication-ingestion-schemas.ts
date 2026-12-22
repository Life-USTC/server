import * as z from "zod";
import {
  PUBLICATION_LARGE_OBJECT_MAX_BYTES,
  PUBLICATION_UPLOAD_CHUNK_BYTES,
} from "@/features/publications/lib/publication-ingestion-limits";

export const publicationIngestionObjectUploadRequirementSchema = z.strictObject(
  {
    kind: z.enum(["body_html", "body_markdown", "media", "asset", "raw_page"]),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  },
);

export const publicationIngestionItemResultSchema = z.strictObject({
  canonicalUrl: z.string().url(),
  sourceId: z.string().min(1),
  revisionHash: z.string().regex(/^[a-f0-9]{64}$/),
  status: z.enum(["created", "updated", "unchanged", "rejected"]),
  publicationId: z.string().nullable(),
  revisionId: z.string().nullable(),
  error: z.string().optional(),
  objectsNeedingUpload: z
    .array(publicationIngestionObjectUploadRequirementSchema)
    .optional(),
});

export const publicationIngestionBatchResponseSchema = z.strictObject({
  batchId: z.string().min(1),
  clientRunId: z.string().min(1),
  payloadDigest: z.string().regex(/^[a-f0-9]{64}$/),
  results: z.array(publicationIngestionItemResultSchema),
});

export const publicationObjectPlanItemSchema = z.strictObject({
  kind: z.enum(["body_html", "body_markdown", "media", "asset", "raw_page"]),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  r2Key: z.string(),
  status: z.enum(["already_present", "upload_required"]),
  uploadUrl: z.string().url().nullable(),
  requiredHeaders: z.strictObject({
    "Content-Type": z.string(),
  }),
});

export const publicationObjectPlanResponseSchema = z.strictObject({
  batchId: z.string(),
  objects: z.array(publicationObjectPlanItemSchema),
});

const publicationObjectUploadReceiptSchema = z.strictObject({
  batchId: z.string(),
  kind: z.enum(["body_html", "body_markdown", "media", "asset", "raw_page"]),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});

export const publicationObjectUploadResponseSchema = z.discriminatedUnion(
  "status",
  [
    publicationObjectUploadReceiptSchema.extend({
      status: z.literal("linked"),
    }),
    publicationObjectUploadReceiptSchema.extend({
      kind: z.enum(["asset", "media"]),
      status: z.literal("partial"),
      nextOffset: z
        .number()
        .int()
        .positive()
        .lt(PUBLICATION_LARGE_OBJECT_MAX_BYTES)
        .multipleOf(PUBLICATION_UPLOAD_CHUNK_BYTES),
    }),
  ],
);
export const publicationImageArchiveListResponseSchema = z.strictObject({
  images: z.array(
    z.strictObject({
      hash: z.string().regex(/^[a-f0-9]{64}$/),
      host: z.string(),
      archived: z.boolean(),
    }),
  ),
  nextAfter: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
});

export const publicationImageArchiveResponseSchema = z.strictObject({
  status: z.enum(["archived", "already_archived"]),
});

export const publicationImageArchiveErrorSchema = z.object({
  error: z.string(),
  code: z.string().optional(),
  upstreamStatus: z.number().int().min(100).max(599).optional(),
});
