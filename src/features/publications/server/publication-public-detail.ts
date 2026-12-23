import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { observeDatabaseOperation } from "@/lib/metrics/database-operation";
import { getCloudflareR2PublicationsBucket } from "@/lib/ports/runtime";
import { presentPublicationBody } from "./publication-body-render";
import { readVerifiedPublicationBody } from "./publication-body-storage";
import { inspectOfficeExtensions } from "./publication-download";
import { publicationObjectKey } from "./publication-ingestion-service";
import {
  mapObjectLink,
  mapPublication,
  type PublicPublicationRevision,
  publicationRelations,
  publicationSource,
  publicationSummary,
  type SummaryRow,
} from "./publication-public-projection";
import type {
  PublicPublicationDetail,
  PublicPublicationSibling,
} from "./publication-public-types";
import { publicPublicationWhereSql } from "./publication-public-visibility";

const PUBLICATION_BODY_MARKDOWN_MAX_BYTES = 32 * 1024 * 1024;
const PUBLICATION_TABLE_SOURCE_MAX_BYTES = 1024 * 1024;

export class PublicationReadStorageUnavailableError extends Error {
  readonly code = "publication_read_storage_unavailable";
}

// Use the same snapshot and visibility predicate for the article and all its
// reprints. The generated key incorporates the Shanghai date of undated items.
const alsoPublishedIn = Prisma.sql`(
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', copy.id, 'canonicalUrl', copy."canonicalUrl", 'source', copy.source,
    'publishedAt', copy."publishedAt" AT TIME ZONE 'UTC'
  ) ORDER BY copy."publishedAt" DESC NULLS LAST, copy.id), '[]'::jsonb)
  FROM (
    SELECT p.id, p."canonicalUrl", p."publishedAt", p."normalizedTitle",
           p."publishedDateShanghai", ${publicationSource} AS source
    FROM "Publication" p
    JOIN "PublicationSource" s ON s.id = p."sourceId"
    JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
    WHERE ${publicPublicationWhereSql()}
  ) AS copy
  WHERE copy."normalizedTitle" = p."normalizedTitle"
    AND copy."publishedDateShanghai" = p."publishedDateShanghai" AND copy.id <> p.id
)`;

export async function readPublicPublicationDetail(
  id: string,
  mode: "api" | "web" | "download",
) {
  type DetailRow = SummaryRow & {
    alsoPublishedIn: (Omit<PublicPublicationSibling, "publishedAt"> & {
      publishedAt: string | null;
    })[];
    bodyText: string | null;
    extractionMethod: string | null;
    classifierVersion: string | null;
    attachmentAliases: unknown;
    imageSourceRefs: {
      imageSourceId: string;
      altText: string | null;
      title: string | null;
      caption: string | null;
    }[];
  };
  const bodyText =
    mode === "api" ? Prisma.sql`cr."bodyText"` : Prisma.sql`NULL::text`;
  const emptyList = Prisma.sql`'[]'::jsonb`;
  const images =
    mode === "download"
      ? emptyList
      : Prisma.sql`COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'imageSourceId', ref."imageSourceId", 'altText', ref."altText",
      'title', ref.title, 'caption', ref.caption
    ) ORDER BY ref."imageSourceId")
    FROM "PublicationRevisionImageSource" ref
    WHERE ref."revisionId" = cr.id
  ), '[]'::jsonb)`;
  const [row] = await prisma.$queryRaw<DetailRow[]>`
    SELECT ${publicationSummary}, ${bodyText} AS "bodyText",
           cr."extractionMethod", cr."classifierVersion",
           cr."rawMetadata"->'attachmentAliases' AS "attachmentAliases",
           ${images} AS "imageSourceRefs",
           ${mode === "download" ? emptyList : alsoPublishedIn} AS "alsoPublishedIn"
    FROM "Publication" p
    ${publicationRelations}
    WHERE p.id = ${id} AND ${publicPublicationWhereSql()}
  `;
  if (!row) return null;
  const {
    publicationId,
    canonicalUrl,
    visiblePublicationType,
    source,
    alsoPublishedIn: siblings,
    ...currentRevision
  } = row;
  return {
    id: publicationId,
    canonicalUrl,
    publicationType: visiblePublicationType,
    source,
    alsoPublishedIn: siblings.map(({ publishedAt, ...sibling }) => ({
      ...sibling,
      publishedAt: publishedAt === null ? null : new Date(publishedAt),
    })),
    currentRevision,
  };
}

export async function getPublicPublicationById(
  id: string,
  { includeBodyText = true } = {},
) {
  const record = await observeDatabaseOperation("publications.detail", () =>
    readPublicPublicationDetail(id, includeBodyText ? "api" : "web"),
  );
  if (!record) return null;
  const publication = mapPublication(record);
  if (!publication) return null;

  const revision = record.currentRevision;
  const [bodyMarkdown] = await Promise.all([
    readBodyObject(revision, "body_markdown"),
    inspectOfficeExtensions(publication.objects, async (file, length) => {
      const stored = await requirePublicationsBucket().get(
        publicationObjectKey("asset", file.sha256),
        { range: { offset: 0, length } },
      );
      if (
        !stored ||
        stored.size !== file.size ||
        (stored.httpMetadata?.contentType &&
          stored.httpMetadata.contentType !== file.contentType)
      )
        return null;
      return stored.body;
    }),
  ]);
  const images = revision.imageSourceRefs.map((ref) => ({
    id: ref.imageSourceId,
    url: `/api/publications/images/${ref.imageSourceId}`,
    altText: ref.altText,
    title: ref.title,
    caption: ref.caption,
  }));
  const body = await presentPublicationBody(
    { ...publication, attachmentAliases: revision.attachmentAliases },
    bodyMarkdown,
    images,
    () => readBodyObject(revision, "body_html"),
  );
  return {
    id: publication.id,
    canonicalUrl: publication.canonicalUrl,
    publicationType: publication.publicationType,
    topics: publication.topics,
    source: publication.source,
    renderedBodyHtml: body.html,
    revision: {
      ...publication.revision,
      images,
      bodyText: revision.bodyText ?? null,
      bodyMarkdown,
      extractionMethod: revision.extractionMethod,
      classifierVersion: revision.classifierVersion,
      objects: body.objects,
    },
    alsoPublishedIn: record.alsoPublishedIn,
  } satisfies PublicPublicationDetail;
}

export function requirePublicationsBucket() {
  const bucket = getCloudflareR2PublicationsBucket();
  if (!bucket) {
    throw new PublicationReadStorageUnavailableError(
      "R2_PUBLICATIONS binding is required",
    );
  }
  return bucket;
}

export async function readBodyObject(
  revision: PublicPublicationRevision,
  kind: "body_markdown" | "body_html",
) {
  const maxBytes =
    kind === "body_markdown"
      ? PUBLICATION_BODY_MARKDOWN_MAX_BYTES
      : PUBLICATION_TABLE_SOURCE_MAX_BYTES;
  const link = revision.objectLinks.find((candidate) => {
    return mapObjectLink(candidate)?.kind === kind;
  });
  const object = link?.object;
  if (!link || !object || object.size > maxBytes) {
    return null;
  }

  return readVerifiedPublicationBody(requirePublicationsBucket(), object);
}
