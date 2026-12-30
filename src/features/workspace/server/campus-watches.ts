import { z } from "zod";
import {
  currentItemsSql,
  type PublicItem,
} from "@/features/agent/server/items";
import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import { ReminderError } from "./reminder-settings";

const occurrenceId = z.string().min(1).max(100);
const operation = z.strictObject({
  action: z.enum(["follow", "unfollow", "remind", "mute"]),
  occurrence: occurrenceId,
  version: z.string().max(256).optional(),
});
const watchLimit = 100;
// UTC storage. A date-only start is Shanghai midnight, an inclusive end
// is the following midnight. The reminder is at 09:00 on the named day.

// The approved statement is selected before time or state filtering. A
// cancellation with no dates must still displace the earlier dated notice.
function watched(userId: string, preview?: string) {
  return Prisma.sql`
    WITH watches AS MATERIALIZED (
      SELECT occurrence, "createdAt" AS since, "remindFrom"
      FROM "UserCampusWatch" WHERE "userId"=${userId}
    ), selected AS (
      SELECT occurrence FROM watches
      ${preview ? Prisma.sql`UNION SELECT ${preview}::text` : Prisma.empty}
    ), latest AS (${currentItemsSql(Prisma.sql`ci.occurrence IN (SELECT occurrence FROM selected)`)})
    SELECT l.*,s.occurrence AS key,w.since,w."remindFrom",
      CASE WHEN l.kind='deadline' THEN
        CASE WHEN l."endDay" THEN l."endsAt"-interval '15 hours' ELSE l."endsAt"-interval '1 hour' END
      WHEN l."startDay" THEN l."startsAt"+interval '9 hours' ELSE l."startsAt"-interval '1 hour' END AS due,
      CASE WHEN l.kind='deadline' THEN l."endsAt"
        WHEN l."startDay" THEN least(l."endsAt",l."startsAt"+interval '1 day')
        ELSE l."startsAt" END AS cutoff
    FROM selected s LEFT JOIN watches w USING (occurrence) LEFT JOIN latest l USING (occurrence)
  `;
}
type Watched = PublicItem & {
  key: string;
  since: Date | null;
  remindFrom: Date | null;
  due: Date | null;
  cutoff: Date | null;
};

function version(row: PublicItem) {
  return `${row.revisionId}:${+row.approvedAt}`;
}

function closed(row: PublicItem) {
  return row.change === "cancelled" || row.change === "resolved";
}

export function watchList(
  userId: string,
  requested: string | null,
  now = new Date(),
) {
  const preview = occurrenceId.safeParse(requested).data;
  return withUserDbContext(userId, async (tx) => {
    const results = await tx.$queryRaw<Watched[]>`
      SELECT * FROM (${watched(userId, preview)}) w
      WHERE since IS NOT NULL OR "revisionId" IS NOT NULL
      ORDER BY (key=${preview ?? ""}) DESC, since DESC,key`;
    return {
      missing:
        requested !== null &&
        !results.some((row) => row.key === requested && row.revisionId),
      limit: watchLimit,
      rows: results.map((row) => ({
        occurrence: row.key,
        following: !!row.since,
        reminder: !!row.remindFrom,
        entry: !row.revisionId
          ? null
          : {
              title: row.title,
              source: row.source,
              publicationId: row.publicationId,
              version: version(row),
              startsAt: row.startsAt,
              endsAt: row.endsAt,
              startDay: row.startDay,
              endDay: row.endDay,
              locations: row.locations,
              change: row.change,
              kind: row.kind,
              closed: closed(row),
              reminderAt:
                !closed(row) &&
                row.due &&
                row.cutoff &&
                row.due < row.cutoff &&
                row.due > now
                  ? row.due
                  : null,
            },
      })),
    };
  });
}

export async function updateWatch(userId: string, input: unknown) {
  const data = operation.safeParse(input);
  if (!data.success) throw new ReminderError(400, "Invalid watch");
  const { action, occurrence, version: expected } = data.data;
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const where = { userId, occurrence };
    if (action === "unfollow") {
      await tx.userCampusWatch.deleteMany({ where });
      return;
    }
    if (action === "mute") {
      await tx.userCampusWatch.updateMany({
        where,
        data: { remindFrom: null },
      });
      return;
    }
    const [row] = await tx.$queryRaw<Watched[]>`
      SELECT * FROM (${watched(userId, occurrence)}) i WHERE key=${occurrence}`;
    if (!row?.revisionId || version(row) !== expected || closed(row))
      throw new ReminderError(409, "Statement changed");
    if (action === "follow") {
      if (row.since) return;
      if ((await tx.userCampusWatch.count({ where: { userId } })) >= watchLimit)
        throw new ReminderError(400, "Watch limit");
      await tx.userCampusWatch.create({ data: where });
      return;
    }
    const now = new Date();
    if (
      !row.since ||
      !row.due ||
      !row.cutoff ||
      row.due >= row.cutoff ||
      row.due <= now
    )
      throw new ReminderError(409, "Reminder unavailable");
    if (!row.remindFrom)
      await tx.userCampusWatch.updateMany({ where, data: { remindFrom: now } });
  });
}

// Calendar callers already have a signed owner or a verified private feed
// credential. Do not duplicate an independently saved official event.
export function watchedCalendar(userId: string) {
  return withUserDbContext(
    userId,
    (tx) => tx.$queryRaw<
      Pick<
        PublicItem,
        | "occurrence"
        | "title"
        | "kind"
        | "publicationId"
        | "startsAt"
        | "endsAt"
        | "startDay"
        | "endDay"
        | "locations"
        | "approvedAt"
      >[]
    >`
    SELECT occurrence,title,kind,"publicationId","startsAt","endsAt","startDay","endDay",locations,"approvedAt"
    FROM (${watched(userId)}) i WHERE change NOT IN ('cancelled','resolved') AND
      (CASE WHEN kind='deadline' THEN "endsAt" ELSE "startsAt" END) IS NOT NULL
      AND NOT EXISTS (SELECT FROM "UserYoungEventSubscription" saved JOIN "YoungEvent" e USING ("youngId")
        WHERE saved."userId"=${userId} AND saved."youngId"=i."youngId" AND e."startAt" IS NOT NULL)
    ORDER BY occurrence`,
  );
}

export function visibleWatchNotices(userId: string, now: Date) {
  return Prisma.sql`
    WITH current AS MATERIALIZED (SELECT * FROM (${watched(userId)}) w WHERE "revisionId" IS NOT NULL),
    due AS (
      SELECT c.*, 'watch_change' AS notification, "approvedAt" AS sent, "approvedAt"+interval '30 days' AS expires,
        jsonb_build_array('change',occurrence,"revisionId",change,title,"startsAt","endsAt",locations,action) AS identity
      FROM current c WHERE live AND "approvedAt">since AND "approvedAt"<=${now} AND change<>'announcement'
      UNION ALL
      SELECT c.*, 'watch_reminder',due,cutoff,jsonb_build_array('remind',occurrence,due)
      FROM current c WHERE change NOT IN ('cancelled','resolved') AND due>"remindFrom"
        AND due<=${now} AND "approvedAt"<=due AND cutoff>${now}
    ), named AS (
      SELECT *,encode(sha256(convert_to(identity::text,'UTF8')),'hex') AS digest FROM due WHERE expires>${now}
    )
    SELECT n.digest AS key,n.notification,n.title,n.source,n.change,n."publicationId",n.locations,n.kind,
      CASE WHEN n.change IN ('cancelled','resolved') THEN NULL
        WHEN n.kind='deadline' AND n."endDay" THEN to_char(n."endsAt"+interval '8 hours'-interval '1 second','YYYY-MM-DD')
        WHEN n.kind='deadline' THEN to_char(n."endsAt"+interval '8 hours','YYYY-MM-DD HH24:MI')
        WHEN n."startDay" THEN to_char(n."startsAt"+interval '8 hours','YYYY-MM-DD')
        ELSE to_char(n."startsAt"+interval '8 hours','YYYY-MM-DD HH24:MI') END AS target,
      n.sent AS "createdAt",n.expires AS "expiresAt",r."readAt"
    FROM named n LEFT JOIN "UserNoticeRead" r ON r."userId"=${userId} AND r."groupKey"=n.digest
  `;
}

export function watchFeedSql(userId: string, now: Date, unread: boolean) {
  return Prisma.sql`
    UNION ALL
    SELECT 'watch:'||n.key,n.notification,n.title,
      concat_ws(' · ',n.source,CASE WHEN n.notification='watch_reminder' THEN CASE WHEN n.kind='deadline' THEN '截止' ELSE '开始' END
        WHEN n.change='cancelled' THEN '已取消' WHEN n.change='resolved' THEN '已恢复' ELSE '已变更' END,n.target,nullif(array_to_string(n.locations,'、'),'')),
      concat_ws(' · ',n.source,CASE WHEN n.notification='watch_reminder' THEN CASE WHEN n.kind='deadline' THEN 'Due' ELSE 'Starts' END
        WHEN n.change='cancelled' THEN 'Cancelled' WHEN n.change='resolved' THEN 'Restored' ELSE 'Updated' END,n.target,nullif(array_to_string(n.locations,', '),'')),
      '/news/'||n."publicationId",NULL,NULL,n."publicationId",NULL,NULL,NULL,NULL,NULL,
      n."createdAt",n."readAt",n."expiresAt",NULL
    FROM (${visibleWatchNotices(userId, now)}) n
    ${unread ? Prisma.sql`WHERE n."readAt" IS NULL` : Prisma.empty}
  `;
}
