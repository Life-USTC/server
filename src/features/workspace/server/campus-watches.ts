import { z } from "zod";
import {
  activityHref,
  noticeActivityId,
} from "@/features/activities/lib/activity";
import {
  currentItemsSql,
  type PublicItem,
} from "@/features/agent/server/items";
import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import { publicationDetailHref } from "@/features/publications/lib/publication-page-navigation";
import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import { afterUserDbCommit } from "@/lib/db/rls-context";
import type { TodoOrigin } from "../lib/workspace-controller-types";
import {
  campusTodoPrefix,
  removeCampusTodos,
  saveCampusTodos,
} from "./campus-todos";
import { ReminderError } from "./reminder-settings";

const occurrenceId = z.string().min(1).max(100);
export const activityWatchChange = z.strictObject({
  action: z.enum(["follow", "unfollow", "remind", "mute"]),
  version: z.string().max(256).optional(),
});
const operation = activityWatchChange.extend({ occurrence: occurrenceId });
const watchLimit = 100;
// UTC storage. A date-only start is Shanghai midnight, an inclusive end
// is the following midnight. The reminder is at 09:00 on the named day.

// The approved statement is selected before time or state filtering. A
// cancellation with no dates must still displace the earlier dated notice.
function watched(userId: string, include: string[] = [], onlyIncluded = false) {
  return Prisma.sql`
    WITH watches AS MATERIALIZED (
      SELECT occurrence, "createdAt" AS since, "remindFrom"
      FROM "UserCampusWatch" WHERE "userId"=${userId}
      ${onlyIncluded ? Prisma.sql`AND occurrence=ANY(${include}::text[])` : Prisma.empty}
    ), selected AS (
      SELECT occurrence FROM watches
      ${include.length ? Prisma.sql`UNION SELECT unnest(${include}::text[])` : Prisma.empty}
    ), latest AS (${currentItemsSql(Prisma.sql`ci.occurrence IN (SELECT occurrence FROM selected)`)})
    SELECT l.*,p."publicationType",s.occurrence AS key,w.since,w."remindFrom",
      CASE WHEN l.kind='deadline' THEN
        CASE WHEN l."endDay" THEN l."endsAt"-interval '15 hours' ELSE l."endsAt"-interval '1 hour' END
      WHEN l."startDay" THEN l."startsAt"+interval '9 hours' ELSE l."startsAt"-interval '1 hour' END AS due,
      CASE WHEN l.kind='deadline' THEN l."endsAt"
        WHEN l."startDay" THEN least(l."endsAt",l."startsAt"+interval '1 day')
        ELSE l."startsAt" END AS cutoff
    FROM selected s LEFT JOIN watches w USING (occurrence) LEFT JOIN latest l USING (occurrence)
    LEFT JOIN "Publication" p ON p.id=l."publicationId"
  `;
}
type Watched = PublicItem & {
  publicationType: "news" | "notice" | null;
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

function reminderAvailable(row: Watched, now: Date) {
  return (
    row.due &&
    row.cutoff &&
    row.due < row.cutoff &&
    row.due > now &&
    !closed(row)
  );
}

function isNoticeItem(row: Watched | undefined): row is Watched {
  return (
    !!row?.revisionId && !row.youngId && !row.occurrence.startsWith("young:")
  );
}

function watchDetails(row: Watched, now: Date) {
  return {
    following: !!row.since,
    reminder: !!row.remindFrom,
    closed: closed(row),
    version: version(row),
    reminderAt: reminderAvailable(row, now) ? row.due : null,
  };
}

function readWatch(
  tx: Prisma.TransactionClient,
  userId: string,
  occurrence: string,
) {
  return tx.$queryRaw<Watched[]>(
    Prisma.sql`SELECT * FROM (${watched(userId, [occurrence], true)}) i`,
  );
}

export function activityWatchStates(
  userId: string,
  occurrences: string[],
  now = new Date(),
) {
  return withUserDbContext(userId, async (tx) => {
    const rows = await tx.$queryRaw<Watched[]>(
      watched(userId, occurrences, true),
    );
    return rows.filter(isNoticeItem).map((row) => ({
      occurrence: row.key,
      watch: watchDetails(row, now),
    }));
  });
}

export async function activityWatchState(userId: string, occurrence: string) {
  const [row] = await activityWatchStates(userId, [occurrence]);
  return row?.watch ?? null;
}

export function watchList(
  userId: string,
  requested: string | null,
  now = new Date(),
) {
  const preview = occurrenceId.safeParse(requested).data;
  return withUserDbContext(userId, async (tx) => {
    const results = await tx.$queryRaw<Watched[]>`
      SELECT * FROM (${watched(userId, preview ? [preview] : [])}) w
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
              publicationType: row.publicationType,
              version: version(row),
              startsAt: row.startsAt,
              endsAt: row.endsAt,
              startDay: row.startDay,
              endDay: row.endDay,
              locations: row.locations,
              change: row.change,
              kind: row.kind,
              youngId: row.youngId,
              closed: closed(row),
              reminderAt: reminderAvailable(row, now) ? row.due : null,
            },
      })),
    };
  });
}

export async function updateWatch(
  userId: string,
  input: unknown,
  scope?: "notice-item",
) {
  const data = operation.safeParse(input);
  if (!data.success) throw new ReminderError(400, "Invalid watch");
  const { action, occurrence, version: expected } = data.data;
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const where = { userId, occurrence };
    const scoped = scope
      ? (await readWatch(tx, userId, occurrence))[0]
      : undefined;
    if (scope && !isNoticeItem(scoped))
      throw new ReminderError(404, "Notice item not found");
    if (action === "unfollow") {
      const removed = await tx.userCampusWatch.deleteMany({ where });
      if (removed.count) {
        await removeCampusTodos(tx, userId, occurrence);
        afterUserDbCommit(() =>
          scheduleInvalidateUserCalendarExportCache(userId),
        );
      }
      return;
    }
    if (action === "mute") {
      await tx.userCampusWatch.updateMany({
        where,
        data: { remindFrom: null },
      });
      return;
    }
    const row = scoped ?? (await readWatch(tx, userId, occurrence))[0];
    if (!row?.revisionId || version(row) !== expected || closed(row))
      throw new ReminderError(409, "Statement changed");
    if (action === "follow") {
      if (row.since) return;
      if (row.kind === "activity" && row.youngId)
        throw new ReminderError(409, "Use the official activity subscription");
      if ((await tx.userCampusWatch.count({ where: { userId } })) >= watchLimit)
        throw new ReminderError(400, "Watch limit");
      await tx.userCampusWatch.create({ data: where });
      await saveCampusTodos(tx, userId, row);
      afterUserDbCommit(() =>
        scheduleInvalidateUserCalendarExportCache(userId),
      );
      return;
    }
    const now = new Date();
    if (!row.since || !reminderAvailable(row, now))
      throw new ReminderError(409, "Reminder unavailable");
    if (!row.remindFrom)
      await tx.userCampusWatch.updateMany({ where, data: { remindFrom: now } });
  });
}

// Resolve only current saves. A retained, edited todo becomes personal after unfollow.
export async function campusTodoOrigins(userId: string) {
  const rows = await withUserDbContext(
    userId,
    (tx) => tx.$queryRaw<
      {
        occurrence: string;
        kind: TodoOrigin["kind"];
        title: string;
        id: string;
      }[]
    >`
    SELECT i.occurrence,
      CASE WHEN i.kind='activity' THEN 'activity' ELSE p."publicationType"::text END AS kind,
      CASE WHEN i.kind='activity' THEN i.title ELSE p.title END AS title,
      CASE WHEN i.kind='activity' THEN COALESCE(i."youngId",'') ELSE p.id END AS id
    FROM (${watched(userId)}) i JOIN "Publication" p ON p.id=i."publicationId"
    WHERE i.kind IN ('activity','deadline')
    UNION ALL
    SELECT 'young:'||e."youngId",'activity',e.name,e."youngId"
    FROM "UserYoungEventSubscription" saved JOIN "YoungEvent" e USING ("youngId")
    WHERE saved."userId"=${userId}
  `,
  );
  return new Map(
    rows.map(
      ({ occurrence, kind, title, id }) =>
        [
          campusTodoPrefix(userId, occurrence),
          {
            kind,
            title,
            href:
              kind === "activity"
                ? activityHref(id || noticeActivityId(occurrence))
                : publicationDetailHref(id, undefined, kind),
          },
        ] as const,
    ),
  );
}

// Calendar callers already have a signed owner or a verified private feed
// credential. Do not duplicate an independently saved official event.
export function watchedCalendar(userId: string) {
  return withUserDbContext(
    userId,
    (tx) => tx.$queryRaw<
      (Pick<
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
        | "youngId"
        | "approvedAt"
      > &
        Pick<Watched, "publicationType">)[]
    >`
    SELECT occurrence,title,kind,"publicationId","publicationType","startsAt","endsAt","startDay","endDay",locations,"youngId","approvedAt"
    FROM (${watched(userId)}) i WHERE change NOT IN ('cancelled','resolved') AND
      kind <> 'deadline' AND "startsAt" IS NOT NULL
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
        AND NOT EXISTS (
          SELECT FROM "UserYoungEventSubscription" s
          WHERE s."userId"=${userId} AND s."youngId"=c."youngId"
        )
    ), named AS (
      SELECT *,encode(sha256(convert_to(identity::text,'UTF8')),'hex') AS digest FROM due WHERE expires>${now}
    )
    SELECT n.digest AS key,n.notification,n.title,n.source,n.change,n."publicationId",n."publicationType",n.locations,n.kind,n.occurrence,n."youngId",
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
      CASE WHEN n.kind='activity' AND (n."youngId" IS NOT NULL OR n.occurrence NOT LIKE 'young:%') THEN
        ${activityHref("")}||coalesce(n."youngId",${noticeActivityId("")}||n.occurrence)
        WHEN n."publicationType"='notice' THEN '/notices/'||n."publicationId"
        ELSE '/news/'||n."publicationId" END,NULL,NULL,n."publicationId",NULL,NULL,NULL,NULL,NULL,
      n."createdAt",n."readAt",n."expiresAt",NULL
    FROM (${visibleWatchNotices(userId, now)}) n
    ${unread ? Prisma.sql`WHERE n."readAt" IS NULL` : Prisma.empty}
  `;
}
