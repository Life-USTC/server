import * as z from "zod";
import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  type Brief,
  type CampusEntry,
  itemState,
  kinds,
  type TimelineFilters,
  views,
} from "../lib/timeline";
import {
  currentItemsSql,
  type PublicItem,
  visibleStatementsSql,
} from "./items";
import { itemSearch, openItemSql } from "./reviewed-search";

function present(row: PublicItem, now: Date): CampusEntry {
  const {
    occurrence,
    publicationId,
    title,
    startsAt,
    endsAt,
    startDay,
    endDay,
    locations,
    audiences,
    tags,
    action,
    evidence,
    imageId,
    source,
    publishedAt,
    youngId,
  } = row;
  return {
    occurrence,
    publicationId,
    title,
    kind: row.kind as CampusEntry["kind"],
    change: row.change as CampusEntry["change"],
    startsAt,
    endsAt,
    startDay,
    endDay,
    locations,
    audiences,
    tags,
    action,
    evidence,
    imageId,
    source,
    publishedAt,
    youngId,
    state: itemState(row, now),
  };
}

// Read only approved projections for the visible revision. Each original
// item follows the latest visible correction even on an older article.
// Independent announcements for one Young session are not corrections.
export async function readBriefs(
  db: Prisma.TransactionClient,
  ids: string[],
  now = new Date(),
) {
  const briefs = new Map<string, Brief>();
  if (!ids.length) return briefs;
  const rows = await db.$queryRaw<
    (PublicItem & {
      parentId: string;
      original: string;
      summary: string;
      intent: string;
      briefTags: string[];
      highlights: string[];
    })[]
  >`
 WITH selected AS (
  SELECT p.id AS "parentId",cr.id AS original,b.summary,b.intent,b.tags AS "briefTags",b.highlights,ci.occurrence,ci.position,ci."youngId",ci.change
  FROM "Publication" p JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
  JOIN "PublicationSource" s ON s.id=p."sourceId" JOIN "CampusBrief" b ON b."revisionId"=cr.id
  LEFT JOIN "CampusItem" ci ON ci."revisionId"=b."revisionId"
  WHERE p.id=ANY(${ids}::text[]) AND ${publicPublicationWhereSql()}
 ), latest AS (${currentItemsSql(Prisma.sql`ci.occurrence IN (SELECT occurrence FROM selected)`)})
 SELECT s."parentId",s.original,s.summary,s.intent,s."briefTags",s.highlights,i.*
 FROM selected s LEFT JOIN latest l USING (occurrence)
 LEFT JOIN (${visibleStatementsSql()}) i ON i.occurrence=s.occurrence AND
   CASE WHEN s.change='announcement' AND l.change='announcement' AND s."youngId"=l."youngId"
     THEN i."revisionId"=s.original AND i.position=s.position
     ELSE i."revisionId"=l."revisionId" AND i.position=l.position
   END
 ORDER BY s."parentId",s.position`;
  for (const row of rows) {
    let brief = briefs.get(row.parentId);
    if (!brief) {
      brief = {
        revisionId: row.original,
        summary: row.summary,
        intent: row.intent,
        tags: row.briefTags,
        highlights: row.highlights,
        items: [],
      };
      briefs.set(row.parentId, brief);
    }
    if (row.occurrence) brief.items.push(present(row, now));
  }
  return briefs;
}

export function parseTimeline(params: URLSearchParams): TimelineFilters {
  return {
    query: z.string().trim().max(100).catch("").parse(params.get("query")),
    kind: z
      .enum(["all", ...kinds])
      .catch("all")
      .parse(params.get("kind")),
    view: z.enum(views).catch("upcoming").parse(params.get("view")),
    page: z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .catch(1)
      .parse(params.get("page")),
  };
}
export async function timeline(
  db: PrismaClient,
  filters: TimelineFilters,
  now = new Date(),
) {
  const limit = 24;
  const { view, kind, query, page } = filters;
  const open = openItemSql(now);
  const scope =
    view === "upcoming"
      ? open
      : view === "changes"
        ? Prisma.sql`change<>'announcement'`
        : view === "archive"
          ? Prisma.sql`(${open}) IS NOT TRUE`
          : Prisma.sql`true`;
  const rows = await db.$queryRaw<(PublicItem & { visibleYoung: boolean })[]>`
 SELECT i.*, EXISTS (
   SELECT 1 FROM "YoungEvent" e WHERE e."youngId"=i."youngId" AND NOT e."sourceMissing"
 ) AS "visibleYoung"
 FROM (${currentItemsSql()}) AS i
 WHERE (kind<>'activity' OR change<>'announcement') AND ${scope}
 ${kind === "all" ? Prisma.empty : Prisma.sql`AND kind=${kind}`}
 ${query ? Prisma.sql`AND ${itemSearch(query, view !== "upcoming")}` : Prisma.empty}
 ORDER BY ${view === "upcoming" ? Prisma.sql`CASE WHEN "startsAt"<=${now} OR "startsAt" IS NULL THEN COALESCE("endsAt","startsAt") ELSE "startsAt" END ASC NULLS LAST,` : Prisma.empty}
 COALESCE("publishedAt","announcedAt") DESC,occurrence
 LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`;
  return {
    items: rows
      .slice(0, limit)
      .map((row) =>
        present(row.visibleYoung ? row : { ...row, youngId: null }, now),
      ),
    next: rows.length > limit,
  };
}
