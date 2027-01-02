import { itemState } from "@/features/agent/lib/timeline";
import { readActivityTasks } from "@/features/agent/server/activity-tasks";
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
    ) AS publications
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
    windows: (await readActivityTasks(db, occurrence)).map(
      ({ title, action, startsAt, endsAt, startDay, endDay }) => ({
        title,
        action,
        startsAt,
        endsAt,
        startDay,
        endDay,
      }),
    ),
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
