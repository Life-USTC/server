import * as z from "zod";
import {
  PUBLICATION_LARGE_OBJECT_MAX_BYTES,
  PUBLICATION_UPLOAD_CHUNK_BYTES,
} from "@/features/publications/lib/publication-ingestion-limits";
import {
  publicationHashSchema,
  publicationObjectReferenceSchema,
} from "./publication-object-reference-schema";

export const publicationIngestionObjectUploadRequirementSchema =
  publicationObjectReferenceSchema;

export const publicationIngestionItemResultSchema = z.strictObject({
  canonicalUrl: z.string().url(),
  sourceId: z.string().min(1),
  revisionHash: publicationHashSchema,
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
  payloadDigest: publicationHashSchema,
  results: z.array(publicationIngestionItemResultSchema),
});

export const publicationObjectPlanItemSchema = z.strictObject({
  ...publicationObjectReferenceSchema.shape,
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
  ...publicationObjectReferenceSchema.shape,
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
      hash: publicationHashSchema,
      host: z.string(),
      archived: z.boolean(),
    }),
  ),
  nextAfter: publicationHashSchema.nullable(),
});

export const publicationImageArchiveResponseSchema = z.strictObject({
  status: z.enum(["archived", "already_archived"]),
});

export const publicationImageArchiveErrorSchema = z.object({
  error: z.string(),
  code: z.string().optional(),
  upstreamStatus: z.number().int().min(100).max(599).optional(),
});
