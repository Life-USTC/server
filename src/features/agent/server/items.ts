import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { type CampusItem, Prisma } from "@/generated/prisma/client";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";

export type PublicItem = CampusItem & {
  publicationId: string;
  publishedAt: Date | null;
  announcedAt: Date;
  source: string;
  approvedAt: Date;
};

// Filter withdrawals before picking the latest statement. A narrow lookup
// may restrict occurrence IDs but must still consider changes to each one.
export function currentItemsSql(filter: Prisma.Sql = Prisma.sql`true`) {
  return Prisma.sql`
 SELECT DISTINCT ON (ci.occurrence) ci.*,p.id AS "publicationId",p."publishedAt",p."createdAt" AS "announcedAt",s.name AS source,b."approvedAt"
 FROM "CampusItem" ci
 JOIN "CampusBrief" b ON b."revisionId"=ci."revisionId"
 JOIN "Publication" p ON p."currentRevisionId"=ci."revisionId"
 JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
 JOIN "PublicationSource" s ON s.id=p."sourceId"
 WHERE ${publicPublicationWhereSql()} AND ${filter}
 ORDER BY ci.occurrence,COALESCE(p."publishedAt",p."createdAt") DESC,p."createdAt" DESC,cr.id DESC,ci.position DESC`;
}

export function matchItemSql(q: string) {
  const needle = q.trim().toLowerCase();
  return Prisma.sql`strpos(lower(concat_ws(' ',title,array_to_string(locations,' '),array_to_string(tags,' '),array_to_string(audiences,' '),source)),${needle})>0`;
}
export async function relatedItems(
  db: Prisma.TransactionClient,
  query: string,
) {
  const rows = await db.$queryRaw<PublicItem[]>`
 SELECT * FROM (${currentItemsSql()}) AS items WHERE ${matchItemSql(query)}
 ORDER BY "publishedAt" DESC NULLS LAST,occurrence LIMIT 6`;
  return rows.map((i) => ({
    occurrence: i.occurrence,
    kind: i.kind,
    title: i.title,
    change: i.change,
    locations: i.locations,
    youngId: i.youngId,
    startsAt: i.startsAt && formatShanghaiTimestamp(i.startsAt),
    endsBefore: i.endsAt && formatShanghaiTimestamp(i.endsAt),
    publicationId: i.publicationId,
  }));
}
