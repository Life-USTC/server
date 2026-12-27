import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";

type View = "links" | "activities" | "notices";
type Counts = Record<View, number>;
type Source = {
  publicationType: "news" | "notice";
  id: string;
  title: string;
  source: string;
  publishedAt: string | null;
};
type Projection = {
  id: string;
  title: string;
  kind: "activity" | "service_change" | "deadline";
  change: "announcement" | "update" | "cancelled" | "resolved";
  youngId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  startDay: boolean;
  endDay: boolean;
  locations: string[];
};
type Result = {
  counts: Counts;
  total: number;
  page: number;
  outcome: (Projection & { sources: Source[] }) | null;
};

export async function monitorPage(db: PrismaClient, query: URLSearchParams) {
  const requestedView = query.get("view");
  const view: View =
    requestedView === "activities" || requestedView === "notices"
      ? requestedView
      : "links";
  const limit = 15;
  const requestedPage = Number(query.get("page"));
  const pageNumber = Number.isSafeInteger(requestedPage)
    ? Math.max(1, Math.min(requestedPage, 2147483647))
    : 1;

  // For earlier approvals, a retained item must have come from the model.
  // Its published link must match the original session proposed for that item.
  const original = Prisma.sql`(j.proposal->'items'->ci.position)`;
  const result = await db.$queryRaw<Result[]>`
    WITH published AS (
      SELECT COALESCE('young:' || ci."youngId", ci.occurrence) AS id,
        ci.title, ci.kind, ci.change, ci."youngId", ci."startsAt", ci."endsAt",
        ci."startDay", ci."endDay", ci.locations, ci."revisionId", ci.position,
        p.id AS "publicationId", p."publicationType", COALESCE(cr.title, p.title) AS "articleTitle",
        cr."publishedAt", s.name AS source, p."createdAt" AS "announcedAt",
        COALESCE(cr."publishedAt", p."publishedAt", p."createdAt") AS "sourceTime"
      FROM "CampusItem" ci
      JOIN "CampusBrief" b ON b."revisionId"=ci."revisionId"
      JOIN "PublicationAgentJob" j ON j."revisionId"=ci."revisionId" AND j.version=b.version
      JOIN "Publication" p ON p."currentRevisionId"=ci."revisionId"
      JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
      JOIN "PublicationSource" s ON s.id=p."sourceId"
      LEFT JOIN "YoungEvent" y ON y."youngId"=ci."youngId" AND NOT y."sourceMissing"
      WHERE ${publicPublicationWhereSql()}
        AND (ci."youngId" IS NULL OR y."youngId" IS NOT NULL)
        AND (
          j.status IN ('published','partial')
          OR (
            j.status='approved'
            AND ${original}->>'kind'=ci.kind
            AND ${original}->>'evidence'=ci.evidence
            AND (ci."youngId" IS NULL OR ${original}->>'youngId'=ci."youngId")
          )
        )
    ), latest AS (
      SELECT DISTINCT ON (id) *,
        CASE WHEN "youngId" IS NOT NULL THEN 'links'
             WHEN kind='activity' THEN 'activities'
             ELSE 'notices' END AS view
      FROM published
      ORDER BY id, "sourceTime" DESC, "announcedAt" DESC, "revisionId" DESC, position DESC
    ), stats AS (
      SELECT
        (SELECT count(DISTINCT (id,"publicationId"))::int
           FROM published WHERE "youngId" IS NOT NULL
             AND id IN (SELECT id FROM latest WHERE view='links')) AS links,
        (count(*) FILTER(WHERE view='activities'))::int AS activities,
        (count(*) FILTER(WHERE view='notices'))::int AS notices,
        (count(*) FILTER(WHERE view=${view}))::int AS total
      FROM latest
    ), summary AS (
      SELECT stats.*,
        LEAST(${pageNumber}::int, GREATEST(1, ceil(total::numeric / ${limit})::int)) AS page
      FROM stats
    ), outcomes AS (
      SELECT * FROM latest WHERE view=${view}
      ORDER BY "sourceTime" DESC, id
      LIMIT ${limit} OFFSET (SELECT (page-1)*${limit} FROM summary)
    )
    SELECT json_build_object(
        'links', w.links,
        'activities', w.activities,
        'notices', w.notices
      ) AS counts,
      w.total, w.page,
      CASE WHEN o.id IS NOT NULL THEN json_build_object(
        'id', o.id,
        'title', COALESCE(y.name, o.title),
        'kind', o.kind,
        'change', o.change,
        'youngId', o."youngId",
        'startsAt', (CASE WHEN y.id IS NULL THEN o."startsAt" ELSE y."startAt" END) AT TIME ZONE 'UTC',
        'endsAt', (CASE WHEN y.id IS NULL THEN o."endsAt" ELSE y."endAt" END) AT TIME ZONE 'UTC',
        'startDay', y.id IS NULL AND o."startDay",
        'endDay', y.id IS NULL AND o."endDay",
        'locations', CASE WHEN y.id IS NULL THEN o.locations ELSE array_remove(ARRAY[y.location], NULL) END,
        'sources', sources.items
      ) END AS outcome
    FROM summary w
    LEFT JOIN outcomes o ON true
    LEFT JOIN "YoungEvent" y ON y."youngId"=o."youngId"
    LEFT JOIN LATERAL (
      SELECT json_agg(json_build_object(
        'id', s."publicationId",
        'title', s."articleTitle",
        'publicationType', s."publicationType",
        'source', s.source,
        'publishedAt', s."publishedAt" AT TIME ZONE 'UTC'
      ) ORDER BY s."sourceTime" DESC, s."publicationId") AS items
      FROM (
        SELECT DISTINCT ON ("publicationId")
          "publicationId", "publicationType", "articleTitle", source, "publishedAt", "sourceTime"
        FROM published WHERE id=o.id
        ORDER BY "publicationId", "sourceTime" DESC, position DESC
      ) s
    ) sources ON o.id IS NOT NULL
    ORDER BY o."sourceTime" DESC, o.id`;

  const { counts, total, page } = result[0];
  const parseDate = (date: string | null) => (date ? new Date(date) : null);
  const rows = result.flatMap(({ outcome }) =>
    outcome
      ? [
          {
            ...outcome,
            startsAt: parseDate(outcome.startsAt),
            endsAt: parseDate(outcome.endsAt),
            sources: outcome.sources.map((source) => ({
              ...source,
              publishedAt: parseDate(source.publishedAt),
            })),
          },
        ]
      : [],
  );
  return { view, counts, page, limit, total, rows };
}
