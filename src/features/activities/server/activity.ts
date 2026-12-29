import { itemState } from "@/features/agent/lib/timeline";
import {
  currentItemsSql,
  type EventPublication,
  type PublicItem,
  visibleStatementsSql,
} from "@/features/agent/server/items";
import type { YoungWebEventDetail } from "@/features/young/server/young-event-service";
import { Prisma } from "@/generated/prisma/client";
import type { Activity } from "../lib/activity";

// Resolve the latest public statement before filtering by date or state.
// A linked session always uses the catalog ID, including during withdrawals.
export function standaloneActivitiesSql(filter: Prisma.Sql = Prisma.sql`true`) {
  return Prisma.sql`
    SELECT i.*, 'notice-' || i.occurrence AS "activityId"
    FROM (${currentItemsSql(filter)}) i
    WHERE i.kind='activity' AND i."youngId" IS NULL AND i.occurrence NOT LIKE 'young:%'`;
}

export function catalogActivity(
  event: YoungWebEventDetail,
  publications: EventPublication[],
  now = new Date(),
): Activity {
  const period = {
    startsAt: event.startAt ? new Date(event.startAt) : null,
    endsAt: event.endAt ? new Date(event.endAt) : null,
    startDay: false,
    endDay: false,
  };
  return {
    ...period,
    source: "young",
    activityId: event.youngId,
    youngId: event.youngId,
    title: event.name,
    locations: event.location ? [event.location] : [],
    publications,
    state: itemState({ ...period, change: "announcement" }, now),
    organizer:
      event.organizingUnit?.name || event.organizer || event.department,
    audiences: [],
    action: null,
    summary: null,
    windows: [],
    hours: event.hours,
    applyEndAt: event.requiresSignup === false ? null : event.applyEndAt,
  };
}

export async function noticeActivity(
  db: Prisma.TransactionClient,
  occurrence: string,
  now = new Date(),
): Promise<Activity | null> {
  const [row] = await db.$queryRaw<
    (PublicItem & {
      activityId: string;
      summary: string;
      windows: {
        title: string;
        action: string | null;
        startsAt: number | null;
        endsAt: number | null;
        startDay: boolean;
        endDay: boolean;
      }[];
      publications: (Omit<EventPublication, "publishedAt"> & {
        publishedAt: number | null;
      })[];
    })[]
  >`
    SELECT a.*,b.summary,(
      SELECT jsonb_agg(to_jsonb(doc) ORDER BY doc."publishedAt" DESC NULLS LAST,doc.id)
      FROM (
        SELECT DISTINCT p.id,p.title,s.source,p."publicationType",extract(epoch FROM p."publishedAt")*1000 AS "publishedAt"
        FROM (${visibleStatementsSql()}) s
        JOIN "Publication" p ON p.id=s."publicationId"
        WHERE s.occurrence=a.occurrence AND s.kind='activity'
      ) doc
    ) AS publications,
    CASE WHEN (
      SELECT count(*) FROM "CampusItem" activity
      WHERE activity."revisionId"=a."revisionId" AND activity.kind='activity'
    ) = 1 THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'title', w.title,
        'action', w.action,
        'startsAt', extract(epoch FROM w."startsAt") * 1000,
        'endsAt', extract(epoch FROM w."endsAt") * 1000,
        'startDay', w."startDay",
        'endDay', w."endDay"
      ) ORDER BY w.position)
      FROM "CampusItem" w
      WHERE w."revisionId"=a."revisionId" AND w.kind='deadline'
    ), '[]'::jsonb) ELSE '[]'::jsonb END AS windows
    FROM (${standaloneActivitiesSql(Prisma.sql`ci.occurrence=${occurrence}`)}) a
    JOIN "CampusBrief" b ON b."revisionId"=a."revisionId"`;
  if (!row) return null;
  const {
    activityId,
    title,
    locations,
    audiences,
    action,
    startsAt,
    endsAt,
    startDay,
    endDay,
    summary,
    windows,
  } = row;
  return {
    source: "notice",
    activityId,
    occurrence,
    title,
    locations,
    audiences,
    action,
    summary,
    windows: windows.map((window) => ({
      title: window.title,
      action: window.action,
      startsAt: window.startsAt === null ? null : new Date(window.startsAt),
      endsAt: window.endsAt === null ? null : new Date(window.endsAt),
      startDay: window.startDay,
      endDay: window.endDay,
    })),
    startsAt,
    endsAt,
    startDay,
    endDay,
    organizer: null,
    state: itemState(row, now),
    publications: row.publications.map((p) => ({
      ...p,
      publishedAt: p.publishedAt === null ? null : new Date(p.publishedAt),
    })),
  };
}
