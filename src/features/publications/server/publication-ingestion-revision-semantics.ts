import { parsePublicationDateInput } from "@/features/publications/lib/publication-date";
import {
  Prisma,
  type PublicationObjectLink,
  type PublicationRevision,
} from "@/generated/prisma/client";
import type { PublicationIngestionBatchRequest } from "@/lib/api/schemas/request-publication-ingestion-schemas";
import { PublicationIngestionBadRequestError } from "./publication-ingestion-errors";
import {
  canonicalPublicationJson,
  publicationTextHash,
} from "./publication-ingestion-keys";

export function parsePublicationDate(value: string | null | undefined) {
  const parsed = parsePublicationDateInput(value);
  if (!(parsed instanceof Date)) {
    throw new PublicationIngestionBadRequestError("Invalid publication date");
  }
  return parsed;
}

export function parseOptionalPublicationDate(value: string | null | undefined) {
  if (value === null || value === undefined) return null;
  return parsePublicationDate(value);
}

function normalizeStoredJson(value: unknown) {
  return value === null ||
    value === undefined ||
    value === Prisma.JsonNull ||
    value === Prisma.DbNull
    ? null
    : value;
}

export function validatePublicationImageSources(
  imageSources: Record<string, string>,
) {
  for (const [hash, value] of Object.entries(imageSources)) {
    if (publicationTextHash(value) !== hash) {
      throw new PublicationIngestionBadRequestError(
        `Image source key does not match its URL: ${hash}`,
      );
    }
  }
}

function normalizeImageMetadata(
  values: Record<
    string,
    { altText?: string | null; title?: string | null; caption?: string | null }
  >,
) {
  return Object.fromEntries(
    Object.entries(values).flatMap(([hash, value]) => {
      const metadata = {
        altText: value.altText ?? null,
        title: value.title ?? null,
        caption: value.caption ?? null,
      };
      return Object.values(metadata).some((part) => part != null)
        ? [[hash, metadata]]
        : [];
    }),
  );
}

type Item = PublicationIngestionBatchRequest["items"][number];
type ActiveItem = Extract<Item, { tombstone: false }>;

const emptyText = {
  title: null,
  author: null,
  reporter: null,
  editor: null,
  originalPublisher: null,
  bodyText: null,
  category: null,
  classifierVersion: null,
  extractionMethod: null,
  sourcePageUrl: null,
  summary: null,
};

type RevisionText = Pick<PublicationRevision, keyof typeof emptyText>;
const textFields = Object.keys(emptyText) as (keyof RevisionText)[];

function revisionText(input?: Partial<RevisionText>): RevisionText {
  const result: RevisionText = { ...emptyText };
  if (input) {
    for (const field of textFields) result[field] = input[field] ?? null;
  }
  return result;
}

// Persist and compare the same article fields. JSON serialization represents
// Date values as UTC timestamps, just as the stored replay comparison does.
export function publicationRevisionFields(item?: ActiveItem) {
  return {
    ...revisionText(item),
    publishedAt: parseOptionalPublicationDate(item?.publishedAt),
    updatedAtSource: parseOptionalPublicationDate(item?.updatedAtSource),
    publicationType: item?.publicationType ?? "other",
    rawMetadata: item?.rawMetadata ?? null,
  };
}

type ManifestIdentity = Pick<
  ActiveItem["objects"][number],
  "kind" | "sha256" | "size"
>;
type ObjectMetadata = Partial<
  Pick<
    PublicationObjectLink,
    "altText" | "filename" | "sourceUrl" | "sortOrder"
  >
>;

// MIME aliases refer to the same content-addressed object. The persisted
// object's canonical content type is checked on the upload route.
function objectSemantics(
  { kind, sha256, size }: ManifestIdentity,
  { altText, filename, sourceUrl, sortOrder }: ObjectMetadata,
) {
  return {
    kind,
    sha256,
    size,
    altText: altText ?? null,
    filename: filename ?? null,
    sourceUrl: sourceUrl ?? null,
    sortOrder: sortOrder ?? null,
  };
}

function sortObjects(objects: ReturnType<typeof objectSemantics>[]) {
  if (objects.length < 2) return objects;
  return objects
    .map((object) => ({ object, key: canonicalPublicationJson(object) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ object }) => object);
}

export function incomingRevisionSemanticsKey(item: Item) {
  const article = item.tombstone ? undefined : item;
  const fields = publicationRevisionFields(article);
  return canonicalPublicationJson({
    ...fields,
    rawMetadata: normalizeStoredJson(fields.rawMetadata),
    isTombstone: item.tombstone,
    imageSources: article?.imageSources ?? {},
    imageMetadata: normalizeImageMetadata(article?.imageMetadata ?? {}),
    objects: sortObjects(
      article?.objects.map((object) => objectSemantics(object, object)) ?? [],
    ),
  });
}

type StoredPublicationRevision = Partial<RevisionText> &
  Pick<
    PublicationRevision,
    "isTombstone" | "publishedAt" | "updatedAtSource" | "publicationType"
  > & {
    rawMetadata: unknown;
    imageSourceRefs?: {
      imageSource: { id: string; url: string } | null;
      altText?: string | null;
      title?: string | null;
      caption?: string | null;
    }[];
    objectLinks?: (ObjectMetadata & {
      object: Omit<ManifestIdentity, "kind"> | null;
      role: ManifestIdentity["kind"];
    })[];
  };

export function storedRevisionSemanticsKey(
  revision: StoredPublicationRevision,
) {
  const imageSources: Record<string, string> = {};
  const metadata: Parameters<typeof normalizeImageMetadata>[0] = {};
  for (const ref of revision.imageSourceRefs ?? []) {
    if (!ref.imageSource) continue;
    imageSources[ref.imageSource.id] = ref.imageSource.url;
    metadata[ref.imageSource.id] = ref;
  }
  const {
    isTombstone,
    publishedAt,
    updatedAtSource,
    publicationType,
    rawMetadata,
  } = revision;
  return canonicalPublicationJson({
    ...revisionText(revision),
    isTombstone,
    publishedAt,
    updatedAtSource,
    publicationType,
    rawMetadata: normalizeStoredJson(rawMetadata),
    imageSources,
    imageMetadata: normalizeImageMetadata(metadata),
    objects: sortObjects(
      (revision.objectLinks ?? []).map((link) =>
        objectSemantics(
          {
            kind: link.role,
            sha256: link.object?.sha256 ?? "",
            size: link.object?.size ?? -1,
          },
          link,
        ),
      ),
    ),
  });
}
