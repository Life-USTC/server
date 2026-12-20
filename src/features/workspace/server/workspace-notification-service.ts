import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import { refreshYoungInbox } from "@/features/young/server/young-notification-service";
import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import { Prisma } from "@/generated/prisma/client";
import type { NotificationCategory } from "@/lib/api/schemas/workspace-reminders";
import { withUserDbContext } from "@/lib/db/prisma";
import { afterUserDbCommit } from "@/lib/db/rls-context";
import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginationInput,
} from "@/lib/pagination";
import { campusReminders, savedSections } from "./campus-reminders";
import { advanceCursors, pendingChanges } from "./notification-changes";
import {
  channelPreference,
  refreshPersonalReminders,
} from "./reminder-settings";
import {
  type CampusNotice,
  sectionChanges,
} from "./section-notification-state";

async function reconcileReminders(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
  reminders: CampusNotice[],
) {
  // Withdrawing an old deadline must not delete the read receipt. A reminder
  // with an unchanged time keeps its ID and any read state, even on a room edit.
  await tx.campusNotification.updateMany({
    where: {
      userId,
      expiresAt: { gt: now },
      dedupeKey: { notIn: reminders.map((row) => row.dedupeKey) },
    },
    data: { expiresAt: now },
  });
  if (!reminders.length) return;
  await tx.$executeRaw`
    INSERT INTO "CampusNotification" AS n
      (id,"userId",kind,title,body,"bodyEn",href,"dedupeKey","sourceId","cursorId","coveredAt",
       "startsAt","endsAt",location,"roomCode","createdAt","expiresAt")
    SELECT gen_random_uuid()::text, ${userId},r.kind,r.title,r.body,r."bodyEn",r.href,r."dedupeKey",
           r."sourceId",r."cursorId",
           CASE WHEN r."startsAt">r."coveredAt" AND r."startsAt"<=r."coveredAt"+public.campus_reminder_lead(r.kind)
                THEN r."coveredAt" END,
           r."startsAt",r."endsAt",r.location,r."roomCode",${now},r."startsAt"
    FROM jsonb_to_recordset(${JSON.stringify(reminders)}::jsonb)
      AS r(kind text,title text,body text,"bodyEn" text,href text,"dedupeKey" text,"sourceId" text,
           "cursorId" text,"coveredAt" timestamp,"startsAt" timestamp,"endsAt" timestamp,location text,"roomCode" text)
    -- Confirm the selected deadline is still current and hold it until the
    -- notice commits. Later edits withdraw the notice in their own transaction.
    WHERE r.kind <> 'todo_due' OR EXISTS (
      SELECT 1 FROM "Todo" t
      WHERE t.id=r."sourceId" AND t."userId"=${userId}
        AND NOT t.completed AND t."dueAt"=r."startsAt"
      FOR SHARE
    )
    ON CONFLICT ("userId","dedupeKey") DO UPDATE
      SET title=EXCLUDED.title,body=EXCLUDED.body,"bodyEn"=EXCLUDED."bodyEn",href=EXCLUDED.href,
          "sourceId"=EXCLUDED."sourceId","cursorId"=EXCLUDED."cursorId","endsAt"=EXCLUDED."endsAt",
          location=EXCLUDED.location,"roomCode"=EXCLUDED."roomCode","expiresAt"=EXCLUDED."expiresAt",
          "coveredAt"=CASE WHEN n."cursorId" IS DISTINCT FROM EXCLUDED."cursorId" THEN EXCLUDED."coveredAt"
                           ELSE coalesce(EXCLUDED."coveredAt", n."coveredAt") END
      WHERE (n.title,n.body,n."bodyEn",n.href,n."sourceId",n."cursorId",n."endsAt",n.location,n."roomCode",n."expiresAt")
        IS DISTINCT FROM (EXCLUDED.title,EXCLUDED.body,EXCLUDED."bodyEn",EXCLUDED.href,EXCLUDED."sourceId",
          EXCLUDED."cursorId",EXCLUDED."endsAt",EXCLUDED.location,EXCLUDED."roomCode",EXCLUDED."expiresAt")
        OR (EXCLUDED."coveredAt" IS NOT NULL AND n."coveredAt" IS DISTINCT FROM EXCLUDED."coveredAt")
  `;
}

export async function refreshWorkspaceNotifications(
  userId: string,
  now = new Date(),
) {
  return withUserDbContext(userId, (tx) => refreshInbox(tx, userId, now));
}

async function refreshInbox(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
) {
  await lockYoungSubscriptionUser(tx, userId);
  await refreshPersonalReminders(tx, now);
  const pending = await pendingChanges(tx, userId, "workspace");
  const youngChanged = await refreshYoungInbox(tx, userId, now, pending.young);
  const sections = await savedSections(tx, userId);
  const { notices, covers } = sectionChanges(
    userId,
    pending.sections,
    sections,
  );
  if (notices.length) await tx.campusNotification.createMany({ data: notices });
  await reconcileReminders(
    tx,
    userId,
    now,
    await campusReminders(tx, userId, now, sections, covers),
  );
  await advanceCursors(tx, userId, pending.all);
  if (youngChanged || notices.length) {
    afterUserDbCommit(() => scheduleInvalidateUserCalendarExportCache(userId));
  }
}

// A changed favorite can be newer than the last scheduled sweep. Keep the
// normal navigation aggregate a single read. Only a pending owner needs the
// locked refresh before the badge can agree with a freshly opened inbox.
export function unreadNotificationsSql(userId: string, now: Date) {
  return Prisma.sql`CASE WHEN EXISTS (
    SELECT 1 FROM "NotificationCursor" c JOIN "NotificationChange" n
      ON n.topic = c.topic AND n.entity = c.entity AND n.revision > c.revision
    WHERE c."userId" = ${userId}
  ) OR EXISTS (
    SELECT 1 FROM "WorkspaceReminder" WHERE "userId"=${userId} AND "nextAt"<=${now}
  ) THEN NULL ELSE ${storedUnreadSql(userId, now)} END`;
}

const campusCategory = Prisma.sql`CASE kind WHEN 'class_start' THEN 'class'
  WHEN 'exam_start' THEN 'exam' WHEN 'homework_due' THEN 'homework'
  WHEN 'todo_due' THEN 'todo' ELSE 'changes' END`;

function inboxAllows(userId: string, category: Prisma.Sql) {
  return Prisma.sql`NOT EXISTS (
    SELECT 1 FROM "NotificationPreference" pref WHERE pref."userId"=${userId}
      AND pref.channel='inbox' AND NOT (${category}=ANY(pref.categories))
  )`;
}

function visibleCampus(userId: string) {
  return Prisma.sql`${inboxAllows(userId, campusCategory)} AND (
    "coveredAt" IS NULL OR NOT ${inboxAllows(userId, Prisma.sql`'changes'`)}
  )`;
}

function storedUnreadSql(userId: string, now: Date) {
  return Prisma.sql`(
    (SELECT count(*) FROM public.visible_young_notifications(${now}::timestamp, true)
      WHERE ${inboxAllows(userId, Prisma.sql`'young'`)})
    + (SELECT count(*) FROM "CampusNotification"
      WHERE "userId"=${userId} AND "readAt" IS NULL AND ${visibleCampus(userId)}
        AND ("expiresAt" IS NULL OR "expiresAt">${now}))
    + (SELECT count(*) FROM "WorkspaceReminderOccurrence"
      WHERE "userId"=${userId} AND "readAt" IS NULL AND "createdAt">${now}::timestamp-interval '30 days'
        AND ${inboxAllows(userId, Prisma.sql`'recurring'`)})
  )`;
}

export async function refreshUnreadCount(userId: string, now: Date) {
  return withUserDbContext(userId, async (tx) => {
    await refreshInbox(tx, userId, now);
    const [row] = await tx.$queryRaw<
      { count: bigint }[]
    >`SELECT ${storedUnreadSql(userId, now)} AS count`;
    return Number(row.count);
  });
}

export async function countUnreadWorkspaceNotifications(
  userId: string,
  now = new Date(),
) {
  return withUserDbContext(userId, async (tx) => {
    const [row] = await tx.$queryRaw<
      { count: bigint | null }[]
    >`SELECT ${unreadNotificationsSql(userId, now)} AS count`;
    return row.count == null
      ? refreshUnreadCount(userId, now)
      : Number(row.count);
  });
}

type InboxQuery = PaginationInput & {
  unread?: boolean;
  delivery?: boolean;
  includePersonal?: boolean;
};
type QQAccess = {
  categories: NotificationCategory[];
  preferences: boolean;
  legacyChangesSince?: string;
};
type QQFilter = {
  categories: NotificationCategory[];
  changesSince: string | null;
  applyCoverage: boolean;
};
type InboxRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  bodyEn: string | null;
  href: string | null;
  youngId: string | null;
  organizerId: string | null;
  sourceId: string | null;
  examJwId?: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  location: string | null;
  roomCode: string | null;
  coveredAt: Date | null;
  createdAt: Date;
  readAt: Date | null;
  expiresAt: Date | null;
};

export async function listWorkspaceNotifications(
  userId: string,
  input: InboxQuery = {},
  now = new Date(),
) {
  return withUserDbContext(userId, async (tx) => {
    await refreshInbox(tx, userId, now);
    return readFeed(tx, userId, input, now);
  });
}

// The QQ adapter may use older source grants. Filter before pagination or
// counting so unauthorized categories cannot influence response metadata.
export async function listQQDeliveries(
  userId: string,
  input: PaginationInput,
  access: QQAccess,
  now = new Date(),
) {
  return withUserDbContext(userId, async (tx) => {
    await refreshInbox(tx, userId, now);
    const row = await tx.notificationPreference.findUnique({
      where: { userId_channel: { userId, channel: "qq" } },
    });
    const preference = channelPreference("qq", row);
    // Until the first write the old binding still owns its switches, including
    // its original change-consent date. New personal text always requires opt-in.
    const changesSince = row
      ? preference.changesSince
      : (access.legacyChangesSince ?? null);
    const categories = access.categories.filter((kind) =>
      kind === "changes"
        ? changesSince !== null
        : preference.categories.includes(kind),
    );
    const includePersonal = categories.includes("recurring");
    const next = includePersonal
      ? await tx.workspaceReminder.findFirst({
          where: { userId, nextAt: { not: null } },
          orderBy: { nextAt: "asc" },
          select: { nextAt: true },
        })
      : null;
    const feed = await readFeed(
      tx,
      userId,
      { ...input, delivery: true, includePersonal },
      now,
      { categories, changesSince, applyCoverage: access.preferences || !row },
    );
    return {
      ...feed,
      preference: access.preferences ? preference : null,
      nextReminderAt: next?.nextAt?.toISOString() ?? null,
    };
  });
}

async function readFeed(
  tx: Prisma.TransactionClient,
  userId: string,
  input: InboxQuery,
  now: Date,
  qq?: QQFilter,
) {
  const { page, pageSize, skip } = normalizePagination(input);
  const unread = Boolean(input.unread || input.delivery);
  const deliveryWindow = input.delivery
    ? Prisma.sql`AND ("expiresAt" IS NOT NULL OR "createdAt">${now}::timestamp-interval '24 hours')`
    : Prisma.empty;
  const young = qq
    ? Prisma.sql`${qq.categories.includes("young")}`
    : input.delivery
      ? Prisma.sql`true`
      : inboxAllows(userId, Prisma.sql`'young'`);
  const since = qq?.categories.includes("changes") ? qq.changesSince : null;
  const categories = qq
    ? Prisma.sql`AND ${campusCategory}=ANY(${qq.categories}::text[])
      ${since ? Prisma.sql`AND (${campusCategory}<>'changes' OR n."createdAt">${new Date(since)})` : Prisma.empty}
      ${since && qq.applyCoverage ? Prisma.sql`AND (n."coveredAt" IS NULL OR n."coveredAt"<=${new Date(since)})` : Prisma.empty}`
    : Prisma.empty;
  const personal = input.includePersonal
    ? Prisma.sql`
    UNION ALL
    SELECT 'reminder:'||o.id,'recurring',o.text,'管理周期提醒','Manage recurring reminders',
      '/workspace/notifications?view=recurring',NULL,NULL,o."reminderId"::text,o."createdAt",NULL,NULL,NULL,NULL,
      o."createdAt",o."readAt",o."createdAt"+${input.delivery ? Prisma.sql`interval '5 minutes'` : Prisma.sql`interval '30 days'`},NULL
    FROM "WorkspaceReminderOccurrence" o JOIN "WorkspaceReminder" r ON r.id=o."reminderId" AND r."userId"=o."userId"
    WHERE o."userId"=${userId} AND o."createdAt"<=${now}
      ${input.delivery || input.unread ? Prisma.sql`AND o."readAt" IS NULL` : Prisma.empty}
      ${
        input.delivery
          ? Prisma.sql`AND o.version=r.version AND NOT r.paused AND o."createdAt">${now}::timestamp-interval '5 minutes'`
          : Prisma.sql`AND o."createdAt">${now}::timestamp-interval '30 days' AND ${inboxAllows(userId, Prisma.sql`'recurring'`)}`
      }
  `
    : Prisma.empty;
  // reminderKey records the stable school exam ID at creation. The QQ
  // adapter needs it to recognize pre-inbox receipts after a row rebuild.
  const rows = await tx.$queryRaw<(InboxRow & { total: bigint })[]>`
    WITH feed AS NOT MATERIALIZED (
      SELECT id,kind,title,body,NULL::text AS "bodyEn",NULL::text AS href,"youngId","organizerId",
        NULL::text AS "sourceId",NULL::timestamp AS "startsAt",NULL::timestamp AS "endsAt",
        NULL::text AS location,NULL::text AS "roomCode",NULL::timestamp AS "coveredAt",
        "createdAt","readAt","expiresAt",NULL::text AS "examJwId"
      FROM public.visible_young_notifications(${now}::timestamp, ${unread})
      WHERE ${young} ${deliveryWindow}
      UNION ALL
      SELECT 'campus:'||n.id,n.kind,n.title,n.body,n."bodyEn",n.href,NULL,NULL,n."sourceId",
        n."startsAt",n."endsAt",n.location,n."roomCode",${qq && !qq.categories.includes("changes") ? Prisma.sql`NULL::timestamp` : Prisma.sql`n."coveredAt"`},n."createdAt",n."readAt",n."expiresAt",
        CASE WHEN n.kind='exam_start' THEN split_part(n."dedupeKey",':',2) END
      FROM "CampusNotification" n
      WHERE n."userId"=${userId} AND (n."expiresAt" IS NULL OR n."expiresAt">${now})
        ${unread ? Prisma.sql`AND n."readAt" IS NULL` : Prisma.empty}
        ${deliveryWindow} ${categories}
        ${
          input.delivery
            ? Prisma.sql`AND (n."cursorId" IS NULL OR EXISTS (
          SELECT 1 FROM "NotificationCursor" c WHERE c."userId"=${userId} AND c.id=n."cursorId"))`
            : Prisma.sql`AND ${visibleCampus(userId)}`
        }
      ${personal}
    )
    SELECT counted.total, n.id,n.kind,n.title,n.body,n."bodyEn",n.href,n."youngId",n."organizerId",n."sourceId",
      CASE n.kind WHEN 'signup_open' THEN e."applyStartAt" WHEN 'signup_deadline' THEN e."applyEndAt"
           ELSE coalesce(n."startsAt", e."startAt") END AS "startsAt",
      CASE WHEN n.kind IN ('signup_open','signup_deadline') THEN e."applyEndAt"
           ELSE coalesce(n."endsAt", e."endAt") END AS "endsAt",
      coalesce(n.location,e.location) AS location,n."roomCode",n."coveredAt",n."createdAt",n."readAt",n."expiresAt"
      ${qq ? Prisma.sql`,n."examJwId"` : Prisma.empty}
    FROM (SELECT count(*) AS total FROM feed) counted
    LEFT JOIN (SELECT * FROM feed ORDER BY "createdAt" DESC,id DESC LIMIT ${pageSize} OFFSET ${skip}) n ON true
    LEFT JOIN "YoungEvent" e ON e."youngId"=n."youngId" AND NOT e."sourceMissing"
    ORDER BY n."createdAt" DESC,n.id DESC
  `;
  const data = rows.flatMap(({ total: _, ...row }) => {
    if (!row.id) return [];
    const href =
      row.href ??
      (row.youngId
        ? `/catalog/young-events/${encodeURIComponent(row.youngId)}`
        : row.organizerId
          ? `/catalog/young-events/organizers/${encodeURIComponent(row.organizerId)}`
          : null);
    return [{ ...row, href }];
  });
  return buildPaginatedResponse(data, page, pageSize, Number(rows[0].total));
}

export async function readWorkspaceNotification(
  userId: string,
  id: string,
  now = new Date(),
  includePersonal = false,
) {
  return withUserDbContext(userId, async (tx) => {
    if (id.startsWith("reminder:")) {
      if (!includePersonal) return { id, success: false };
      const count = await tx.$executeRaw`
        UPDATE "WorkspaceReminderOccurrence" SET "readAt"=coalesce("readAt",${now})
        WHERE "userId"=${userId} AND id=${id.slice("reminder:".length)}
          AND "createdAt">${now}::timestamp-interval '30 days' AND ${inboxAllows(userId, Prisma.sql`'recurring'`)}
      `;
      return { id, success: count === 1 };
    }
    const campus = id.startsWith("campus:");
    const table = campus
      ? Prisma.sql`"CampusNotification"`
      : Prisma.sql`"YoungNotification"`;
    const count = await tx.$executeRaw`
      UPDATE ${table} SET "readAt"=coalesce("readAt",${now})
      WHERE "userId"=${userId} AND id=${campus ? id.slice("campus:".length) : id}
        AND ("expiresAt" IS NULL OR "expiresAt">${now})
        AND ${campus ? visibleCampus(userId) : inboxAllows(userId, Prisma.sql`'young'`)}
    `;
    return { id, success: count === 1 };
  });
}
