import * as z from "zod";
import { parsePublicationDateInput } from "@/features/publications/lib/publication-date";
import {
  PUBLICATION_INGESTION_BATCH_MAX_ITEMS,
  PUBLICATION_LARGE_OBJECT_MAX_BYTES,
  PUBLICATION_REVISION_MAX_OBJECTS,
  publicationObjectMaxBytes,
} from "@/features/publications/lib/publication-ingestion-limits";

/** Crawler timestamps may be date-only or Shanghai-local naive datetimes. */
const publicationDateTimeSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => parsePublicationDateInput(value) instanceof Date, {
    message: "Invalid publication date",
  });

export { publicationDateTimeSchema };

const sourceIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9._-]*$/);

const urlSchema = z
  .string()
  .trim()
  .url()
  .max(2_048)
  .refine((value) => {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  }, "Only HTTP(S) URLs are supported");
const publicationImageSourceUrlSchema = z
  .string()
  .min(1)
  .max(2_048)
  .refine((value) => value === value.trim(), "Image URL cannot be padded")
  .url()
  .refine((value) => {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  }, "Only HTTP(S) URLs are supported");
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const contentTypeSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^\s/]+\/[A-Za-z0-9!#$&^_.+-]+$/);

export const publicationObjectManifestSchema = z
  .strictObject({
    kind: z.enum(["body_html", "body_markdown", "media", "asset", "raw_page"]),
    sha256: sha256Schema,
    size: z
      .number()
      .int()
      .nonnegative()
      .max(PUBLICATION_LARGE_OBJECT_MAX_BYTES),
    contentType: contentTypeSchema,
    sortOrder: z.number().int().nonnegative().max(10_000).optional(),
    altText: z.string().trim().max(1_000).optional(),
    filename: z.string().trim().min(1).max(500).optional(),
    sourceUrl: urlSchema.optional(),
  })
  .refine((object) => object.size <= publicationObjectMaxBytes(object.kind), {
    path: ["size"],
    message: "Object size exceeds the limit for its kind",
  });

/**
 * Original publication image URLs keyed by the lowercase SHA-256 digest of
 * their exact UTF-8 URL. The digest is checked again by ingestion before it
 * is persisted so the public image route never trusts an arbitrary key.
 */
export const publicationImageSourcesSchema = z
  .record(sha256Schema, publicationImageSourceUrlSchema)
  .refine((value) => Object.keys(value).length <= 1_000, {
    message: "At most 1000 publication image sources are allowed",
  })
  .default({});

const NUL_CHARACTER = "\u0000";
const NUL_CHARACTER_MESSAGE = "NUL characters are not allowed";

function addNulCharacterIssues(
  value: unknown,
  path: Array<string | number>,
  context: z.RefinementCtx,
) {
  if (typeof value === "string") {
    if (value.includes(NUL_CHARACTER)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: NUL_CHARACTER_MESSAGE,
        path,
      });
    }
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((nested, index) => {
      addNulCharacterIssues(nested, [...path, index], context);
    });
    return;
  }

  if (!value || typeof value !== "object") return;

  for (const [key, nested] of Object.entries(value)) {
    const nestedPath = [
      ...path,
      key.includes(NUL_CHARACTER) ? "[invalid-string]" : key,
    ];
    if (key.includes(NUL_CHARACTER)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: NUL_CHARACTER_MESSAGE,
        path: nestedPath,
      });
    }
    addNulCharacterIssues(nested, nestedPath, context);
  }
}

export const publicationSourceDescriptorSchema = z.strictObject({
  id: sourceIdSchema,
  name: z.string().trim().min(1).max(200),
  organizationLevel: z.string().trim().min(1).max(80).optional(),
  allowedHosts: z.array(z.string().trim().min(1).max(253)).max(100).optional(),
  blockedHosts: z.array(z.string().trim().min(1).max(253)).max(100).optional(),
  seedUrls: z.array(urlSchema).max(100).optional(),
  aliases: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
  discoveryOnly: z.boolean().optional(),
  maxImagesPerPage: z.number().int().min(1).max(1_000).nullable().optional(),
});

const publicationItemBaseSchema = {
  sourceId: sourceIdSchema,
  canonicalUrl: urlSchema,
  revisionHash: sha256Schema,
  observedAt: publicationDateTimeSchema,
};

const publicationItemSchema = z.union([
  z.strictObject({
    ...publicationItemBaseSchema,
    tombstone: z.literal(false).optional().default(false),
    publicationType: z.enum(["news", "notice", "other"]),
    title: z.string().trim().min(1).max(1_000),
    author: z.string().trim().max(500).nullable().optional(),
    reporter: z.string().trim().max(500).nullable().optional(),
    editor: z.string().trim().max(500).nullable().optional(),
    originalPublisher: z.string().trim().max(500).nullable().optional(),
    publishedAt: publicationDateTimeSchema.nullable().optional(),
    updatedAtSource: publicationDateTimeSchema.nullable().optional(),
    category: z.string().trim().max(500).nullable().optional(),
    summary: z.string().trim().max(20_000).nullable().optional(),
    bodyText: z.string().max(5_000_000).nullable().optional(),
    sourcePageUrl: urlSchema.nullable().optional(),
    extractionMethod: z.string().trim().max(200).nullable().optional(),
    classifierVersion: z.string().trim().max(200).nullable().optional(),
    rawMetadata: z.record(z.string(), z.unknown()).nullable().optional(),
    imageSources: publicationImageSourcesSchema,
    imageMetadata: z
      .record(
        sha256Schema,
        z.strictObject({
          altText: z.string().trim().max(1_000).nullable().optional(),
          title: z.string().trim().max(1_000).nullable().optional(),
          caption: z.string().trim().max(4_000).nullable().optional(),
        }),
      )
      .optional(),
    objects: z
      .array(publicationObjectManifestSchema)
      .max(PUBLICATION_REVISION_MAX_OBJECTS)
      .default([]),
  }),
  z.strictObject({
    ...publicationItemBaseSchema,
    tombstone: z.literal(true),
  }),
]);

export const publicationIngestionBatchRequestSchema = z
  .strictObject({
    protocolVersion: z.literal("1"),
    producerVersion: z.string().trim().min(1).max(200),
    clientRunId: z.string().trim().min(1).max(200),
    batchId: z.string().trim().min(1).max(200),
    observedAt: publicationDateTimeSchema,
    revisionPolicy: z.literal("missingOnly").optional(),
    sources: z.array(publicationSourceDescriptorSchema).min(1).max(500),
    items: z
      .array(publicationItemSchema)
      .min(1)
      .max(PUBLICATION_INGESTION_BATCH_MAX_ITEMS),
  })
  .superRefine((payload, context) => {
    addNulCharacterIssues(payload, [], context);
    for (const [index, item] of payload.items.entries()) {
      if (item.tombstone) continue;
      for (const hash of Object.keys(item.imageMetadata ?? {})) {
        if (!(hash in item.imageSources))
          context.addIssue({
            code: "custom",
            path: ["items", index, "imageMetadata", hash],
            message: "Image metadata must reference a registered image source",
          });
      }
    }
  });

export const publicationObjectPlanRequestSchema = z
  .strictObject({
    batchId: z.string().trim().min(1).max(200),
    objects: z
      .array(
        z.strictObject({
          kind: publicationObjectManifestSchema.shape.kind,
          sha256: sha256Schema,
        }),
      )
      .min(1)
      .max(500),
  })
  .superRefine((payload, context) => {
    addNulCharacterIssues(payload, [], context);
  });

export const publicationObjectUploadParamsSchema = z
  .strictObject({
    batchId: z.string().trim().min(1).max(200),
    kind: publicationObjectManifestSchema.shape.kind,
    sha256: sha256Schema,
  })
  .superRefine((payload, context) => {
    addNulCharacterIssues(payload, [], context);
  });

export type PublicationIngestionBatchRequest = z.output<
  typeof publicationIngestionBatchRequestSchema
>;
export type PublicationObjectManifest = z.output<
  typeof publicationObjectManifestSchema
>;
export type PublicationImageSources = z.output<
  typeof publicationImageSourcesSchema
>;
export type PublicationObjectPlanRequest = z.output<
  typeof publicationObjectPlanRequestSchema
>;
export type PublicationObjectUploadParams = z.output<
  typeof publicationObjectUploadParamsSchema
>;

export const publicationImageArchiveQuerySchema = z.strictObject({
  after: sha256Schema.optional(),
  limit: z.coerce.number().int().min(1).max(60).default(60),
});
