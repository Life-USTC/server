import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import { refreshYoungInbox } from "@/features/young/server/young-notification-service";
import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginationInput,
} from "@/lib/pagination";
import { campusReminders, savedSections } from "./campus-reminders";
import { advanceCursors, pendingChanges } from "./notification-changes";
import {
  type CampusNotice,
  type SectionSnapshot,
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
           r."sourceId",r."cursorId",r."coveredAt",r."startsAt",r."endsAt",r.location,r."roomCode",${now},r."startsAt"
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
  const changed = await withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const youngChanged = await refreshYoungInbox(tx, userId, now);
    const pending = await pendingChanges<SectionSnapshot>(
      tx,
      userId,
      "section",
    );
    const sections = await savedSections(tx, userId);
    const { notices, covers } = sectionChanges(userId, pending, sections);
    if (notices.length)
      await tx.campusNotification.createMany({ data: notices });
    await reconcileReminders(
      tx,
      userId,
      now,
      await campusReminders(tx, userId, now, sections, covers),
    );
    await advanceCursors(tx, userId, pending);
    return youngChanged || notices.length > 0;
  });
  if (changed) scheduleInvalidateUserCalendarExportCache(userId);
}

// A changed favorite can be newer than the last scheduled sweep. Keep the
// normal navigation aggregate a single read. Only a pending owner needs the
// locked refresh before the badge can agree with a freshly opened inbox.
export function unreadNotificationsSql(userId: string, now: Date) {
  return Prisma.sql`CASE WHEN EXISTS (
    SELECT 1 FROM "NotificationCursor" c JOIN "NotificationChange" n
      ON n.topic = c.topic AND n.entity = c.entity AND n.revision > c.revision
    WHERE c."userId" = ${userId}
  ) THEN NULL ELSE ${storedUnreadSql(userId, now)} END`;
}

function storedUnreadSql(userId: string, now: Date) {
  return Prisma.sql`(
    (SELECT count(*) FROM "YoungNotification"
      WHERE "userId"=${userId} AND "readAt" IS NULL AND ("expiresAt" IS NULL OR "expiresAt">${now}))
    + (SELECT count(*) FROM "CampusNotification"
      WHERE "userId"=${userId} AND "readAt" IS NULL AND "coveredAt" IS NULL
        AND ("expiresAt" IS NULL OR "expiresAt">${now}))
  )`;
}

export async function refreshUnreadCount(userId: string, now: Date) {
  await refreshWorkspaceNotifications(userId, now);
  return withUserDbContext(userId, async (tx) => {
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

type InboxQuery = PaginationInput & { unread?: boolean; delivery?: boolean };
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
  await refreshWorkspaceNotifications(userId, now);
  const { page, pageSize, skip } = normalizePagination(input);
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const visible = Prisma.sql`"userId"=${userId} AND ("expiresAt" IS NULL OR "expiresAt">${now})
    ${input.unread || input.delivery ? Prisma.sql`AND "readAt" IS NULL` : Prisma.empty}
    ${input.delivery ? Prisma.sql`AND ("expiresAt" IS NOT NULL OR "createdAt">${cutoff})` : Prisma.empty}`;
  // Limit and count the union, not each table. Delivery additionally checks
  // membership, and can use a covered reminder when changes are switched off.
  const rows = await withUserDbContext(
    userId,
    (tx) => tx.$queryRaw<(InboxRow & { total: bigint })[]>`
    WITH feed AS NOT MATERIALIZED (
      SELECT id,kind,title,body,NULL::text AS "bodyEn",NULL::text AS href,"youngId","organizerId",
        NULL::text AS "sourceId",NULL::timestamp AS "startsAt",NULL::timestamp AS "endsAt",
        NULL::text AS location,NULL::text AS "roomCode",NULL::timestamp AS "coveredAt",
        "createdAt","readAt","expiresAt"
      FROM "YoungNotification" WHERE ${visible}
      UNION ALL
      SELECT 'campus:'||n.id,n.kind,n.title,n.body,n."bodyEn",n.href,NULL,NULL,n."sourceId",
        n."startsAt",n."endsAt",n.location,n."roomCode",n."coveredAt",n."createdAt",n."readAt",n."expiresAt"
      FROM "CampusNotification" n WHERE ${visible}
        ${
          input.delivery
            ? Prisma.sql`AND (n."cursorId" IS NULL OR EXISTS (
          SELECT 1 FROM "NotificationCursor" c WHERE c."userId"=${userId} AND c.id=n."cursorId"))`
            : Prisma.sql`AND "coveredAt" IS NULL`
        }
    )
    SELECT counted.total, n.id,n.kind,n.title,n.body,n."bodyEn",n.href,n."youngId",n."organizerId",n."sourceId",
      CASE n.kind WHEN 'signup_open' THEN e."applyStartAt" WHEN 'signup_deadline' THEN e."applyEndAt"
           ELSE coalesce(n."startsAt", e."startAt") END AS "startsAt",
      CASE WHEN n.kind IN ('signup_open','signup_deadline') THEN e."applyEndAt"
           ELSE coalesce(n."endsAt", e."endAt") END AS "endsAt",
      coalesce(n.location,e.location) AS location,n."roomCode",n."coveredAt",n."createdAt",n."readAt",n."expiresAt"
    FROM (SELECT count(*) AS total FROM feed) counted
    LEFT JOIN (SELECT * FROM feed ORDER BY "createdAt" DESC,id DESC LIMIT ${pageSize} OFFSET ${skip}) n ON true
    LEFT JOIN "YoungEvent" e ON e."youngId"=n."youngId" AND NOT e."sourceMissing"
    ORDER BY n."createdAt" DESC,n.id DESC
  `,
  );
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
) {
  return withUserDbContext(userId, async (tx) => {
    const campus = id.startsWith("campus:");
    const table = campus
      ? Prisma.sql`"CampusNotification"`
      : Prisma.sql`"YoungNotification"`;
    const count = await tx.$executeRaw`
      UPDATE ${table} SET "readAt"=coalesce("readAt",${now})
      WHERE "userId"=${userId} AND id=${campus ? id.slice("campus:".length) : id}
        AND ("expiresAt" IS NULL OR "expiresAt">${now})
        ${campus ? Prisma.sql`AND "coveredAt" IS NULL` : Prisma.empty}
    `;
    return { id, success: count === 1 };
  });
}
