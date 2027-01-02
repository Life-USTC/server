import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { type CampusItem, Prisma } from "@/generated/prisma/client";

export type PublicItem = CampusItem & {
  publicationId: string;
  publishedAt: Date | null;
  announcedAt: Date;
  source: string;
  approvedAt: Date;
};

function visibleSourcesSql() {
  return Prisma.sql`
 FROM "CampusItem" ci
 JOIN "CampusBrief" b ON b."revisionId"=ci."revisionId"
 JOIN "Publication" p ON p."currentRevisionId"=ci."revisionId"
 JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
 JOIN "PublicationSource" s ON s.id=p."sourceId"
 WHERE ${publicPublicationWhereSql()}`;
}

export function visibleStatementsSql() {
  return Prisma.sql`
 SELECT ci.*,p.id AS "publicationId",p."publishedAt",p."createdAt" AS "announcedAt",s.name AS source,b."approvedAt"
 ${visibleSourcesSql()}`;
}

// Keep every public source for the exact session, including follow-up notices.
// The timeline instead collapses these to the latest state of the occurrence.
export type EventPublication = {
  id: string;
  publicationType: "news" | "notice";
  title: string;
  source: string;
  publishedAt: Date | null;
};

export function eventPublications(
  db: Prisma.TransactionClient,
  youngId: string,
) {
  return db.$queryRaw<EventPublication[]>`
    SELECT p.id, p."publicationType", COALESCE(cr.title,p.title) AS title, s.name AS source, cr."publishedAt"
    ${visibleSourcesSql()}
    AND ci."youngId"=${youngId} AND ci.kind='activity'
    GROUP BY p.id, cr.id, s.name
    ORDER BY COALESCE(p."publishedAt",p."createdAt") DESC, p.id`;
}

// Filter withdrawals before picking the latest statement. A narrow lookup
// may restrict occurrence IDs but must still consider changes to each one.
export function currentItemsSql(filter: Prisma.Sql = Prisma.sql`true`) {
  return Prisma.sql`
 SELECT DISTINCT ON (ci.occurrence) ci.* FROM (${visibleStatementsSql()}) ci
 WHERE ${filter}
 ORDER BY ci.occurrence,COALESCE(ci."publishedAt",ci."announcedAt") DESC,ci."announcedAt" DESC,ci."revisionId" DESC,ci.position DESC`;
}
