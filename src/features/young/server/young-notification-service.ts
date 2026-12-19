import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import type { Prisma } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginationInput,
} from "@/lib/pagination";
import {
  addShanghaiTime,
  startOfShanghaiDay,
} from "@/lib/time/shanghai-format";
import {
  youngEventChangeBody,
  youngEventState,
  youngReminderCandidates,
  youngSignupReminderExpiry,
  youngSignupRemindersBlocked,
} from "./young-notification-state";
import { lockYoungSubscriptionUser } from "./young-subscription-service";

type EventChange = {
  youngId: string;
  state: string;
  reminderKeys: string[];
  name: string;
  body: string;
};

async function recordEventChanges(
  tx: Prisma.TransactionClient,
  userId: string,
  changes: EventChange[],
  now: Date,
) {
  // The caller holds the owner's lock. Keep each event's valid keys together
  // and use the revision the database assigned to this subscription.
  const updated = await tx.$queryRaw<
    {
      id: string;
      youngId: string;
      revision: number;
      name: string;
      body: string;
    }[]
  >`
    WITH changes AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb)
        AS c("youngId" text, state text, "reminderKeys" text[], name text, body text)
    ), obsolete AS (
      DELETE FROM "YoungNotification" n USING changes c
      WHERE n."userId" = ${userId} AND n."youngId" = c."youngId"
        AND n."readAt" IS NULL AND n.kind IN ('signup_open', 'signup_deadline', 'event_start')
        AND n."dedupeKey" <> ALL(c."reminderKeys")
    )
    UPDATE "UserYoungEventSubscription" s
    SET "observedState" = c.state, "observedRevision" = s."observedRevision" + 1
    FROM changes c
    WHERE s."userId" = ${userId} AND s."youngId" = c."youngId"
    RETURNING s.id, s."youngId", s."observedRevision" AS revision, c.name, c.body
  `;
  if (updated.length !== changes.length)
    throw new Error("Missing Young subscription during notification refresh");

  // Unlike periodic reminders, a duplicate revision must fail the transaction.
  await tx.youngNotification.createMany({
    data: updated.map((event) => ({
      userId,
      youngId: event.youngId,
      kind: "event_changed",
      title: event.name,
      body: event.body,
      dedupeKey: `${event.id}:change:${event.revision}`,
      createdAt: now,
    })),
  });
}

export async function refreshYoungNotifications(
  userId: string,
  now = new Date(),
) {
  const changed = await withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const subscriptions = await tx.userYoungEventSubscription.findMany({
      where: { userId },
      select: {
        id: true,
        observedState: true,
        createdAt: true,
        remindSignup: true,
        remindDeadline: true,
        remindStart: true,
        event: {
          select: {
            youngId: true,
            name: true,
            location: true,
            status: true,
            signupStatusCode: true,
            requiresSignup: true,
            sourceMissing: true,
            startAt: true,
            endAt: true,
            applyStartAt: true,
            applyEndAt: true,
          },
        },
      },
    });
    const changes: EventChange[] = [];
    const blockedSignups: string[] = [];
    const notifications: Prisma.YoungNotificationCreateManyInput[] = [];
    for (const subscription of subscriptions) {
      const event = subscription.event;
      const state = youngEventState(event);
      const candidates = youngReminderCandidates(event, subscription, now);
      const reminderKey = (kind: string, at: Date | null) =>
        `${subscription.id}:${kind}:${at?.toISOString()}`;
      if (state !== subscription.observedState) {
        changes.push({
          youngId: event.youngId,
          state,
          name: event.name,
          body: youngEventChangeBody(
            subscription.observedState,
            state,
            event.sourceMissing,
          ),
          reminderKeys: candidates.map((item) =>
            reminderKey(item.kind, item.at),
          ),
        });
      } else if (youngSignupRemindersBlocked(event, now)) {
        // A requiresSignup edit or the passage of time can invalidate an
        // unread reminder without changing the stored event snapshot.
        const expiry = youngSignupReminderExpiry(event);
        if (expiry && expiry > now) blockedSignups.push(event.youngId);
      }
      for (const candidate of candidates) {
        const dedupeKey = reminderKey(candidate.kind, candidate.at);
        notifications.push({
          userId,
          youngId: event.youngId,
          kind: candidate.kind,
          title: event.name,
          body: candidate.label,
          dedupeKey,
          createdAt: now,
          expiresAt: candidate.end,
        });
      }
    }
    if (changes.length) await recordEventChanges(tx, userId, changes, now);
    if (blockedSignups.length) {
      await tx.youngNotification.deleteMany({
        where: {
          userId,
          youngId: { in: blockedSignups },
          kind: { in: ["signup_open", "signup_deadline"] },
          readAt: null,
          expiresAt: { gt: now },
        },
      });
    }

    const dayEnd = startOfShanghaiDay(now);
    const dayStart = addShanghaiTime(dayEnd, -1, "day");
    const digests = await tx.$queryRaw<
      {
        organizerId: string | null;
        youngId: string | null;
        title: string;
        total: bigint;
        names: string[];
        schoolOrganizerSourceIds: string[];
      }[]
    >`
      WITH ranked AS (
        SELECT f."organizerId", e.name,
               row_number() OVER (
                 PARTITION BY f."organizerId" ORDER BY e."startAt", e."youngId"
               ) AS position
        FROM "UserYoungOrganizerSubscription" f
        JOIN "YoungEvent" e ON e."organizerId" = f."organizerId"
        WHERE f."userId" = ${userId}
          AND e."createdAt" >= ${dayStart} AND e."createdAt" < ${dayEnd}
          AND e."createdAt" > f."createdAt"
          AND NOT e."sourceMissing" AND e."startAt" >= ${now}
      ), school_favorites AS (
        SELECT f."sourceId", f."createdAt", COALESCE(o.name, f.name) AS name
        FROM "UserYoungSchoolOrganizerFavorite" f
        LEFT JOIN "YoungOrganization" o ON o."sourceId" = f."sourceId"
        WHERE f."userId" = ${userId}
      ), eligible_events AS (
        SELECT id, "youngId", name, "departmentId", "createdAt"
        FROM "YoungEvent"
        WHERE EXISTS (SELECT 1 FROM school_favorites)
          AND "createdAt" >= ${dayStart} AND "createdAt" < ${dayEnd}
          AND NOT "sourceMissing" AND "startAt" >= ${now}
      ), school_matches AS (
        SELECT e."youngId", e.name, f."sourceId", f.name AS organizer
        FROM school_favorites f
        JOIN "YoungEventOrganizationMember" m ON m."organizationSourceId" = f."sourceId"
        JOIN eligible_events e ON e.id = m."eventId" AND e."createdAt" > f."createdAt"
        UNION
        SELECT e."youngId", e.name, f."sourceId", f.name AS organizer
        FROM school_favorites f
        JOIN eligible_events e ON e."departmentId" = f."sourceId" AND e."createdAt" > f."createdAt"
        WHERE NOT EXISTS (
          SELECT 1 FROM "YoungEventOrganizationMember" m
          WHERE m."eventId" = e.id AND m.role = 'organizing_unit'
        )
      )
      SELECT r."organizerId", NULL AS "youngId", o.name AS title, count(*) AS total,
             array_agg(r.name ORDER BY r.position) FILTER (WHERE r.position <= 10) AS names,
             ARRAY[]::text[] AS "schoolOrganizerSourceIds"
      FROM ranked r
      JOIN "YoungOrganizer" o ON o.id = r."organizerId"
      GROUP BY r."organizerId", o.name
      UNION ALL
      SELECT NULL, "youngId", name, count(*),
             array_agg(DISTINCT organizer ORDER BY organizer),
             array_agg(DISTINCT "sourceId" ORDER BY "sourceId")
      FROM school_matches
      GROUP BY "youngId", name
    `;
    for (const {
      organizerId,
      youngId,
      title,
      total,
      names,
      schoolOrganizerSourceIds,
    } of digests) {
      notifications.push({
        userId,
        organizerId,
        youngId,
        kind: "organizer_digest",
        title,
        body: youngId
          ? names.join(" · ")
          : `${total} 个新活动 / new events: ${names.join(" · ")}${total > names.length ? " …" : ""}`,
        dedupeKey: youngId
          ? `school-organizer:${youngId}`
          : `organizer:${organizerId}:${dayStart.toISOString()}`,
        schoolOrganizerSourceIds,
        createdAt: now,
      });
    }
    if (notifications.length)
      await tx.youngNotification.createMany({
        data: notifications,
        skipDuplicates: true,
      });
    return changes.length > 0;
  });
  if (changed) scheduleInvalidateUserCalendarExportCache(userId);
}

export async function countUnreadYoungNotifications(
  userId: string,
  now = new Date(),
) {
  return withUserDbContext(userId, (tx) =>
    tx.youngNotification.count({
      where: {
        userId,
        readAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
  );
}

export async function listYoungNotifications(
  userId: string,
  input: PaginationInput & { unread?: boolean } = {},
  now = new Date(),
) {
  await refreshYoungNotifications(userId, now);
  const { page, pageSize, skip } = normalizePagination(input);
  return withUserDbContext(userId, async (tx) => {
    const where = {
      userId,
      ...(input.unread ? { readAt: null } : {}),
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    };
    const total = await tx.youngNotification.count({ where });
    const rows = await tx.youngNotification.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        youngId: true,
        organizerId: true,
        kind: true,
        title: true,
        body: true,
        createdAt: true,
        readAt: true,
        expiresAt: true,
      },
    });
    return buildPaginatedResponse(rows, page, pageSize, total);
  });
}

export async function readYoungNotification(userId: string, id: string) {
  return withUserDbContext(userId, async (tx) => {
    const row = await tx.youngNotification.findFirst({
      where: { id, userId },
      select: { readAt: true },
    });
    if (!row) return { id, success: false };
    await tx.youngNotification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { id, success: true };
  });
}
