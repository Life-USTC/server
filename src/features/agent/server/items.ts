import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { type CampusItem, Prisma } from "@/generated/prisma/client";

export type PublicItem = CampusItem & {
  publicationId: string;
  publishedAt: Date | null;
  announcedAt: Date;
  source: string;
  approvedAt: Date;
};

export function visibleStatementsSql() {
  return Prisma.sql`
 SELECT ci.*,p.id AS "publicationId",p."publishedAt",p."createdAt" AS "announcedAt",s.name AS source,b."approvedAt"
 FROM "CampusItem" ci
 JOIN "CampusBrief" b ON b."revisionId"=ci."revisionId"
 JOIN "Publication" p ON p."currentRevisionId"=ci."revisionId"
 JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
 JOIN "PublicationSource" s ON s.id=p."sourceId"
 WHERE ${publicPublicationWhereSql()}`;
}

// Filter withdrawals before picking the latest statement. A narrow lookup
// may restrict occurrence IDs but must still consider changes to each one.
export function currentItemsSql(filter: Prisma.Sql = Prisma.sql`true`) {
  return Prisma.sql`
 SELECT DISTINCT ON (ci.occurrence) ci.* FROM (${visibleStatementsSql()}) ci
 WHERE ${filter}
 ORDER BY ci.occurrence,COALESCE(ci."publishedAt",ci."announcedAt") DESC,ci."announcedAt" DESC,ci."revisionId" DESC,ci.position DESC`;
}
