import {
  Prisma,
  type Publication,
  type PublicationObject,
  type PublicationObjectLink,
  type PublicationRevision,
} from "@/generated/prisma/client";
import { projectionColumns } from "@/lib/db/sql-literals";
import { publicationObjectKey } from "./publication-ingestion-service";
import type {
  PublicPublicationListItem,
  PublicPublicationObject,
  PublicPublicationRevisionSummary,
  PublicPublicationSource,
} from "./publication-public-types";
import { isPublicPublicationType } from "./publication-public-visibility";

export const PUBLIC_OBJECT_STATUSES = ["verified", "linked"] as const;

function isPublicObjectStatus(
  status: string,
): status is (typeof PUBLIC_OBJECT_STATUSES)[number] {
  return PUBLIC_OBJECT_STATUSES.includes(
    status as (typeof PUBLIC_OBJECT_STATUSES)[number],
  );
}

const revisionSummaryFields = [
  "id",
  "revisionHash",
  "observedAt",
  "isTombstone",
  "publicationType",
  "title",
  "author",
  "reporter",
  "editor",
  "originalPublisher",
  "publishedAt",
  "updatedAtSource",
  "category",
  "summary",
  "sourcePageUrl",
] as const satisfies readonly (keyof PublicationRevision)[];

export type PublicPublicationObjectLink = Pick<
  PublicationObjectLink,
  "role" | "sortOrder" | "altText" | "filename" | "sourceUrl"
> & {
  object: Pick<
    PublicationObject,
    "kind" | "sha256" | "size" | "contentType" | "r2Key" | "status"
  >;
};

export type PublicPublicationRevision = Pick<
  PublicationRevision,
  (typeof revisionSummaryFields)[number]
> & {
  analysis: { topics: string[] };
  objectLinks: PublicPublicationObjectLink[];
};

type PublicPublicationRecord = Pick<
  Publication,
  "id" | "canonicalUrl" | "publicationType"
> & {
  source: PublicPublicationSource;
  currentRevision: PublicPublicationRevision;
};

export type SummaryRow = PublicPublicationRevision & {
  publicationId: string;
  canonicalUrl: string;
  visiblePublicationType: Publication["publicationType"];
  source: PublicPublicationSource;
};

export const publicationSource = Prisma.sql`jsonb_build_object(
    'id', s.id, 'name', s.name, 'organizationLevel', s."organizationLevel"
  )`;

// Both readers keep the revision timestamps as native columns. Only project
// links for the selected publications and let mapObjectLink enforce visibility.
export const publicationSummary = Prisma.sql`
  p.id AS "publicationId", p."canonicalUrl", p."publicationType" AS "visiblePublicationType",
  jsonb_build_object('topics', coalesce(a.topics,'{}'::text[])) AS analysis,
  ${publicationSource} AS source,
  ${projectionColumns("cr", revisionSummaryFields)},
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'role', link.role, 'sortOrder', link."sortOrder", 'altText', link."altText",
      'filename', link.filename, 'sourceUrl', link."sourceUrl", 'object',
      jsonb_build_object(
        'kind', obj.kind, 'sha256', obj.sha256, 'size', obj.size,
        'contentType', obj."contentType", 'r2Key', obj."r2Key", 'status', obj.status
      )
    ) ORDER BY link."sortOrder", link."createdAt")
    FROM "PublicationObjectLink" link
    JOIN "PublicationObject" obj ON obj.id = link."objectId"
    WHERE link."revisionId" = cr.id
  ), '[]'::jsonb) AS "objectLinks"`;

export const publicationRelations = Prisma.sql`
  JOIN "PublicationSource" s ON s.id = p."sourceId"
  JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
  LEFT JOIN "PublicationAnalysis" a ON a."revisionId" = cr.id`;

function objectReadUrl(kind: string, sha256: string) {
  return `/api/publications/objects/${kind}/${sha256}`;
}

export function mapObjectLink(link: PublicPublicationObjectLink) {
  const object = link.object;
  if (
    !object ||
    !isPublicObjectStatus(object.status) ||
    object.kind !== link.role ||
    object.r2Key !== publicationObjectKey(object.kind, object.sha256)
  ) {
    return null;
  }

  return {
    kind: object.kind,
    sha256: object.sha256,
    size: object.size,
    contentType: object.contentType,
    status: object.status,
    url: objectReadUrl(object.kind, object.sha256),
    sortOrder: link.sortOrder,
    altText: link.altText,
    filename: link.filename ?? null,
    sourceUrl: link.sourceUrl ?? null,
  } satisfies PublicPublicationObject;
}

function mapObjects(revision: PublicPublicationRevision) {
  const objects: PublicPublicationObject[] = [];
  for (const link of revision.objectLinks) {
    const object = mapObjectLink(link);
    if (object) objects.push(object);
  }
  return objects;
}

function mapRevisionSummary(revision: PublicPublicationRevision) {
  return {
    id: revision.id,
    revisionHash: revision.revisionHash,
    observedAt: revision.observedAt,
    title: revision.title ?? "",
    author: revision.author,
    reporter: revision.reporter ?? null,
    editor: revision.editor ?? null,
    originalPublisher: revision.originalPublisher ?? null,
    publishedAt: revision.publishedAt,
    updatedAtSource: revision.updatedAtSource,
    category: revision.category,
    summary: revision.summary,
    sourcePageUrl: revision.sourcePageUrl,
  } satisfies PublicPublicationRevisionSummary;
}

export function mapPublication(
  record: PublicPublicationRecord,
): PublicPublicationListItem | null {
  const revision = record.currentRevision;
  if (
    !revision ||
    revision.isTombstone ||
    !isPublicPublicationType(record.publicationType) ||
    !isPublicPublicationType(revision.publicationType)
  ) {
    return null;
  }

  return {
    id: record.id,
    canonicalUrl: record.canonicalUrl,
    publicationType: record.publicationType,
    topics: revision.analysis?.topics ?? [],
    source: record.source,
    revision: mapRevisionSummary(revision),
    objects: mapObjects(revision),
  };
}
