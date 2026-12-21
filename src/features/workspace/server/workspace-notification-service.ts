import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import { recordYoungInboxChanges } from "@/features/young/server/young-notification-service";
import { Prisma } from "@/generated/prisma/client";
import type { NotificationCategory } from "@/lib/api/schemas/workspace-reminders";
import { withUserDbContext } from "@/lib/db/prisma";
import { afterUserDbCommit } from "@/lib/db/rls-context";
import {
  buildSqlPageResponse,
  countedPageSql,
  type PageRow,
} from "@/lib/db/sql-page";
import { observeDatabaseOperation } from "@/lib/metrics/database-operation";
import { hasRequiredFeatureScope } from "@/lib/oauth/scope-registry";
import { normalizePagination, type PaginationInput } from "@/lib/pagination";
import { campusReminderInputs, campusReminders } from "./campus-reminders";
import {
  keywordFeedSql,
  readKeywordNotice,
  visibleKeywordNotices,
} from "./notice-keywords";
import { advanceCursors, beginInboxRefresh } from "./notification-changes";
import { acknowledgeNotification } from "./notification-receipt";
import { channelPreference } from "./reminder-settings";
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
      kind: { in: ["class_start", "exam_start", "homework_due", "todo_due"] },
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
  const pending = await beginInboxRefresh(tx, now, "workspace");
  const youngChanged = await recordYoungInboxChanges(tx, userId, pending.young);
  const { sections, candidates } = await campusReminderInputs(tx, userId, now);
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
    campusReminders(userId, now, sections, covers, candidates),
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

const campusCategory = Prisma.sql`CASE n.kind WHEN 'class_start' THEN 'class'
  WHEN 'exam_start' THEN 'exam' WHEN 'homework_due' THEN 'homework'
  WHEN 'todo_due' THEN 'todo'
  WHEN 'weather_daily' THEN 'weather' WHEN 'weather_rain_start' THEN 'weather'
  WHEN 'weather_rain_stop' THEN 'weather' ELSE 'changes' END`;

function inboxAllows(userId: string, category: Prisma.Sql) {
  return Prisma.sql`NOT EXISTS (
    SELECT 1 FROM "NotificationPreference" pref WHERE pref."userId"=${userId}
      AND pref.channel='inbox' AND NOT (${category}=ANY(pref.categories))
  )`;
}

function visibleCampus(userId: string) {
  return Prisma.sql`(${campusCategory}='weather' OR ${inboxAllows(userId, campusCategory)}) AND (
    n."coveredAt" IS NULL OR NOT ${inboxAllows(userId, Prisma.sql`'changes'`)}
  )`;
}

function activeNotice(now: Date) {
  return Prisma.sql`(n."expiresAt" IS NULL OR n."expiresAt">${now})`;
}

const inboxHistory = Prisma.sql`interval '30 days'`;
const deliveryHistory = Prisma.sql`interval '5 minutes'`;

function visibleOccurrence(userId: string, now: Date) {
  return Prisma.sql`n."createdAt"<=${now}
    AND n."createdAt">${now}::timestamp-${inboxHistory}
    AND ${inboxAllows(userId, Prisma.sql`'recurring'`)}`;
}

function storedUnreadSql(userId: string, now: Date) {
  return Prisma.sql`(
    (SELECT count(*) FROM (${visibleKeywordNotices(userId, now)}) n WHERE n."readAt" IS NULL)
    +
    (SELECT count(*) FROM public.visible_young_notifications(${now}::timestamp, true)
      WHERE ${inboxAllows(userId, Prisma.sql`'young'`)})
    + (SELECT count(*) FROM "CampusNotification" n
      WHERE n."userId"=${userId} AND n."readAt" IS NULL
        AND ${activeNotice(now)} AND ${visibleCampus(userId)})
    + (SELECT count(*) FROM "WorkspaceReminderOccurrence" n
      WHERE n."userId"=${userId} AND n."readAt" IS NULL AND ${visibleOccurrence(userId, now)})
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

// All transports apply the same extra grants to both listing and reading.
// Callers must still require the corresponding workspace.notification grant.
export function personalInboxAccess(
  principal:
    | { kind: "anonymous" | "session" }
    | { kind: "oauth"; scopes: ReadonlySet<string> },
) {
  const canRead = (
    feature: "workspace.reminder" | "workspace.notice-keyword",
  ) =>
    principal.kind === "session" ||
    (principal.kind === "oauth" &&
      hasRequiredFeatureScope(principal.scopes, { feature, action: "read" }));
  return {
    includePersonal: canRead("workspace.reminder"),
    includeKeywords: canRead("workspace.notice-keyword"),
  };
}

type InboxAccess = ReturnType<typeof personalInboxAccess>;
type InboxQuery = PaginationInput &
  Partial<InboxAccess> & {
    unread?: boolean;
    delivery?: boolean;
  };
type FeedQuery = InboxQuery & { includeUnreadCount?: boolean };
type QQAccess = {
  weather: boolean;
  categories: NotificationCategory[];
  preferences: boolean;
  legacyChangesSince?: string;
};
type QQFilter = {
  dailyNoticeId: string | null;
  rainNoticeId: string | null;
  categories: NotificationCategory[];
  changesSince: string | null;
  applyCoverage: boolean;
};
type InboxTotals = { unreadCount?: bigint };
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
  const { page } = await readWorkspaceInbox(userId, input, now);
  return page;
}

export function readWorkspaceInbox(
  userId: string,
  input: FeedQuery,
  now: Date,
) {
  return withUserDbContext(userId, async (tx) => {
    // Measure the interactive refresh, including the owner lock. Scheduled
    // batches already report their total duration and can span many owners.
    await observeDatabaseOperation("workspace.inbox_refresh", () =>
      refreshInbox(tx, userId, now),
    );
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
    const weather = access.weather
      ? await tx.weatherReminder.findUnique({
          where: { userId },
          select: {
            dailyQQ: true,
            rainQQ: true,
            dailyNextAt: true,
            rainNextAt: true,
            dailyNoticeId: true,
            rainNoticeId: true,
          },
        })
      : null;
    const dailyNoticeId = weather?.dailyQQ ? weather.dailyNoticeId : null;
    const rainNoticeId = weather?.rainQQ ? weather.rainNoticeId : null;
    const clocks = [
      next?.nextAt,
      weather?.dailyQQ && weather.dailyNextAt,
      weather?.rainQQ && weather.rainNextAt,
    ]
      .filter((clock): clock is Date => clock instanceof Date)
      .sort((a, b) => a.getTime() - b.getTime());
    const { page: feed } = await readFeed(
      tx,
      userId,
      { ...input, delivery: true, includePersonal },
      now,
      {
        categories,
        changesSince,
        dailyNoticeId,
        rainNoticeId,
        applyCoverage: access.preferences || !row,
      },
    );
    // Avoid reading the chart JSON on every poll and on unrelated pages.
    const dailyPayload =
      dailyNoticeId && feed.data.some((item) => item.kind === "weather_daily")
        ? await tx.weatherReminder.findUnique({
            where: { userId, dailyNoticeId },
            select: { dailyForecast: true },
          })
        : null;
    return {
      ...feed,
      data: feed.data.map((item) =>
        item.kind === "weather_daily"
          ? { ...item, weather: dailyPayload?.dailyForecast }
          : item,
      ),
      preference: access.preferences ? preference : null,
      nextReminderAt: clocks[0]?.toISOString() ?? null,
    };
  });
}

function qqCategoryFilter(qq: QQFilter, now: Date) {
  const since = qq.categories.includes("changes") ? qq.changesSince : null;
  const recentChanges = since
    ? Prisma.sql`AND (${campusCategory} <> 'changes' OR n."createdAt" > ${new Date(since)})`
    : Prisma.empty;
  const coverage =
    since && qq.applyCoverage
      ? Prisma.sql`AND (n."coveredAt" IS NULL OR n."coveredAt" <= ${new Date(since)})`
      : Prisma.empty;
  return Prisma.sql`AND (
    (n.kind = 'weather_daily' AND n.id = ${qq.dailyNoticeId}
      AND n."startsAt" > ${now}::timestamp - interval '15 minutes')
    OR (n.kind IN ('weather_rain_start', 'weather_rain_stop') AND n.id = ${qq.rainNoticeId}
      AND n."createdAt" > ${now}::timestamp - ${deliveryHistory})
    OR (${campusCategory} = ANY(${qq.categories}::text[]) ${recentChanges} ${coverage})
  )`;
}

type FeedScope = {
  userId: string;
  now: Date;
  delivery: boolean;
  unreadOnly: Prisma.Sql;
  deliveryWindow: Prisma.Sql;
};

function personalReminderRows({
  userId,
  now,
  delivery,
  unreadOnly,
}: FeedScope) {
  const reminder = delivery
    ? Prisma.sql`JOIN "WorkspaceReminder" r ON r.id = n."reminderId" AND r."userId" = n."userId"`
    : Prisma.empty;
  const visible = delivery
    ? Prisma.sql`n.version = r.version AND NOT r.paused
        AND n."createdAt" <= ${now}
        AND n."createdAt" > ${now}::timestamp - ${deliveryHistory}`
    : visibleOccurrence(userId, now);
  return Prisma.sql`
    UNION ALL
    SELECT
      'reminder:' || n.id, 'recurring', n.text, '管理周期提醒', 'Manage recurring reminders',
      '/workspace/reminders', NULL, NULL, n."reminderId"::text,
      n."createdAt", NULL, NULL, NULL, NULL, n."createdAt", n."readAt",
      n."createdAt" + ${delivery ? deliveryHistory : inboxHistory}, NULL
    FROM "WorkspaceReminderOccurrence" n
    ${reminder}
    WHERE n."userId" = ${userId} ${unreadOnly}
      AND ${visible}
  `;
}

function campusNoticeRows(scope: FeedScope, qq?: QQFilter) {
  const { userId, now, delivery, unreadOnly, deliveryWindow } = scope;
  const coveredAt =
    qq && !qq.categories.includes("changes")
      ? Prisma.sql`NULL::timestamp`
      : Prisma.sql`n."coveredAt"`;
  const expiresAt = qq
    ? Prisma.sql`CASE
        WHEN n.kind = 'weather_daily'
          THEN least(n."expiresAt", n."startsAt" + interval '15 minutes')
        WHEN n.kind IN ('weather_rain_start', 'weather_rain_stop')
          THEN least(n."expiresAt", n."createdAt" + ${deliveryHistory})
        ELSE n."expiresAt"
      END`
    : Prisma.sql`n."expiresAt"`;
  const visible = delivery
    ? Prisma.sql`(n."cursorId" IS NULL OR EXISTS (
        SELECT 1 FROM "NotificationCursor" c
        WHERE c."userId" = ${userId} AND c.id = n."cursorId"
      ))`
    : visibleCampus(userId);
  // QQ needs the stable school exam ID to recognize receipts after a row rebuild.
  return Prisma.sql`
    SELECT
      'campus:' || n.id, n.kind, n.title, n.body, n."bodyEn", n.href, NULL, NULL,
      n."sourceId", n."startsAt", n."endsAt", n.location, n."roomCode",
      ${coveredAt}, n."createdAt", n."readAt", ${expiresAt},
      CASE WHEN n.kind = 'exam_start' THEN split_part(n."dedupeKey", ':', 2) END
    FROM "CampusNotification" n
    WHERE n."userId" = ${userId} AND ${activeNotice(now)}
      ${unreadOnly}
      ${deliveryWindow}
      ${qq ? qqCategoryFilter(qq, now) : Prisma.empty}
      AND ${visible}
  `;
}

async function readFeed(
  tx: Prisma.TransactionClient,
  userId: string,
  input: FeedQuery,
  now: Date,
  qq?: QQFilter,
) {
  const pagination = normalizePagination(input);
  const unread = Boolean(input.unread || input.delivery);
  const deliveryWindow = input.delivery
    ? Prisma.sql`AND (n."expiresAt" IS NOT NULL OR n."createdAt" > ${now}::timestamp - interval '24 hours')`
    : Prisma.empty;
  const young = qq
    ? Prisma.sql`${qq.categories.includes("young")}`
    : input.delivery
      ? Prisma.sql`true`
      : inboxAllows(userId, Prisma.sql`'young'`);
  const unreadOnly = unread ? Prisma.sql`AND n."readAt" IS NULL` : Prisma.empty;
  const delivery = Boolean(input.delivery);
  const scope = { userId, now, delivery, unreadOnly, deliveryWindow };
  const campus = campusNoticeRows(scope, qq);
  const personal = input.includePersonal
    ? personalReminderRows(scope)
    : Prisma.empty;
  const keywords =
    input.includeKeywords && !delivery && !qq
      ? keywordFeedSql(userId, now, unread)
      : Prisma.empty;
  const feed = Prisma.sql`
    SELECT
      id, kind, title, body, NULL::text AS "bodyEn", NULL::text AS href,
      "youngId", "organizerId", NULL::text AS "sourceId",
      NULL::timestamp AS "startsAt", NULL::timestamp AS "endsAt",
      NULL::text AS location, NULL::text AS "roomCode", NULL::timestamp AS "coveredAt",
      "createdAt", "readAt", "expiresAt", NULL::text AS "examJwId"
    FROM public.visible_young_notifications(${now}::timestamp, ${unread}) n
    WHERE ${young} ${deliveryWindow}
    UNION ALL
    ${campus}
    ${personal}
    ${keywords}
  `;
  const orderBy = Prisma.sql`p."createdAt" DESC, p.id DESC`;
  // A receipt can commit while the list is open. Count unread rows in
  // the page statement, after applying every visibility filter. On the
  // unread view the existing total is already the badge.
  const aggregates =
    input.includeUnreadCount && !unread
      ? Prisma.sql`count(*) FILTER (WHERE "readAt" IS NULL) AS "unreadCount"`
      : undefined;
  const rows = await tx.$queryRaw<(PageRow<InboxRow> & InboxTotals)[]>`
    ${countedPageSql(feed, orderBy, { ...pagination, aggregates })}
    SELECT page_total.*, p.id,p.kind,p.title,p.body,p."bodyEn",p.href,p."youngId",p."organizerId",p."sourceId",
      CASE p.kind WHEN 'signup_open' THEN e."applyStartAt" WHEN 'signup_deadline' THEN e."applyEndAt"
           ELSE coalesce(p."startsAt", e."startAt") END AS "startsAt",
      CASE WHEN p.kind IN ('signup_open','signup_deadline') THEN e."applyEndAt"
           ELSE coalesce(p."endsAt", e."endAt") END AS "endsAt",
      coalesce(p.location,e.location) AS location,p."roomCode",p."coveredAt",p."createdAt",p."readAt",p."expiresAt"
      ${qq ? Prisma.sql`,p."examJwId"` : Prisma.empty}
    FROM page_total
    LEFT JOIN page_rows p ON true
    LEFT JOIN "YoungEvent" e ON e."youngId"=p."youngId" AND NOT e."sourceMissing"
    ORDER BY ${orderBy}
  `;
  const page = buildSqlPageResponse(
    rows,
    "id",
    pagination,
    ({ unreadCount: _, ...row }: InboxRow & InboxTotals) => {
      const href =
        row.href ??
        (row.youngId
          ? `/catalog/young-events/${encodeURIComponent(row.youngId)}`
          : row.organizerId
            ? `/catalog/young-organizers/${encodeURIComponent(row.organizerId)}`
            : null);
      return { ...row, href };
    },
  );
  const unreadCount = unread ? rows[0].total : rows[0].unreadCount;
  return {
    page,
    unreadCount: unreadCount == null ? undefined : Number(unreadCount),
  };
}

export async function readWorkspaceNotification(
  userId: string,
  id: string,
  { includeKeywords, includePersonal }: InboxAccess,
  now = new Date(),
) {
  return withUserDbContext(userId, async (tx) => {
    if (id.startsWith("notice:")) {
      if (!includeKeywords) return { id, success: false };
      return readKeywordNotice(tx, userId, id, now);
    }
    if (id.startsWith("reminder:")) {
      if (!includePersonal) return { id, success: false };
      const success = await acknowledgeNotification(
        tx,
        "recurring",
        userId,
        id.slice("reminder:".length),
        now,
        visibleOccurrence(userId, now),
      );
      return { id, success };
    }
    const campus = id.startsWith("campus:");
    const success = await acknowledgeNotification(
      tx,
      campus ? "campus" : "young",
      userId,
      campus ? id.slice("campus:".length) : id,
      now,
      Prisma.sql`${activeNotice(now)} AND ${campus ? visibleCampus(userId) : inboxAllows(userId, Prisma.sql`'young'`)}`,
    );
    return { id, success };
  });
}
