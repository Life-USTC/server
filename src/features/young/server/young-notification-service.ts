import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import {
  advanceCursors,
  pendingChanges,
} from "@/features/workspace/server/notification-changes";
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
  projectedChange,
  projectedState,
  type YoungProjection,
  youngEventChangeBody,
  youngReminderCandidates,
  youngSignupReminderExpiry,
  youngSignupRemindersBlocked,
} from "./young-notification-state";
import { lockYoungSubscriptionUser } from "./young-subscription-service";

type EventChange = {
  youngId: string;
  state: string;
  reminderKeys: string[];
  title: string;
  signupExpiry: Date | null;
  history: { name: string; body: string; at: Date }[];
};

async function recordEventChanges(
  tx: Prisma.TransactionClient,
  userId: string,
  changes: EventChange[],
) {
  // Each event may have crossed several committed revisions between polls.
  // Keep the original subscription-scoped IDs across old and new clients.
  const updates = changes.map(({ history, ...change }) => ({
    ...change,
    steps: history.length,
  }));
  const updated = await tx.$queryRaw<
    { id: string; youngId: string; revision: number }[]
  >`
    WITH changes AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(updates)}::jsonb)
        AS c("youngId" text, state text, "reminderKeys" text[], steps int, title text, "signupExpiry" timestamp)
    ), obsolete AS (
      DELETE FROM "YoungNotification" n USING changes c
      WHERE n."userId" = ${userId} AND n."youngId" = c."youngId"
        AND n."readAt" IS NULL AND n.kind IN ('signup_open', 'signup_deadline', 'event_start')
        AND n."dedupeKey" <> ALL(c."reminderKeys")
    ), retained AS (
      UPDATE "YoungNotification" n SET title=c.title,
        "expiresAt"=CASE WHEN n.kind='signup_open' THEN c."signupExpiry" ELSE n."expiresAt" END
      FROM changes c WHERE n."userId"=${userId} AND n."youngId"=c."youngId"
        AND n."readAt" IS NULL AND n."dedupeKey" = ANY(c."reminderKeys")
    )
    UPDATE "UserYoungEventSubscription" s
    SET "observedState" = c.state, "observedRevision" = s."observedRevision" + c.steps
    FROM changes c
    WHERE s."userId" = ${userId} AND s."youngId" = c."youngId"
    RETURNING s.id, s."youngId", s."observedRevision" AS revision
  `;
  const rows = new Map(updated.map((row) => [row.youngId, row]));
  await tx.youngNotification.createMany({
    data: changes.flatMap(({ youngId, history }) => {
      const row = rows.get(youngId);
      if (!row)
        throw new Error(
          "Missing Young subscription during notification refresh",
        );
      return history.map(({ name, body, at }, i) => ({
        userId,
        youngId,
        kind: "event_changed",
        title: name,
        body,
        dedupeKey: `${row.id}:change:${row.revision - history.length + i + 1}`,
        createdAt: at,
      }));
    }),
  });
}

export async function refreshYoungNotifications(
  userId: string,
  now = new Date(),
) {
  const changed = await withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    return refreshYoungInbox(tx, userId, now);
  });
  if (changed) scheduleInvalidateUserCalendarExportCache(userId);
}

export async function refreshYoungInbox(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
) {
  const subscriptions = await tx.userYoungEventSubscription.findMany({
    where: { userId },
    select: {
      id: true,
      observedState: true,
      observedRevision: true,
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
  const pending = await pendingChanges<YoungProjection>(tx, userId, "young");
  const revisions = new Map<string, typeof pending>();
  for (const change of pending) {
    const rows = revisions.get(change.entity) ?? [];
    rows.push(change);
    revisions.set(change.entity, rows);
  }
  const changes: EventChange[] = [];
  const blockedSignups: string[] = [];
  const notifications: Prisma.YoungNotificationCreateManyInput[] = [];
  for (const subscription of subscriptions) {
    const event = subscription.event;
    const candidates = youngReminderCandidates(event, subscription, now);
    const reminderKey = (kind: string, at: Date | null) =>
      `${subscription.id}:${kind}:${at?.toISOString()}`;
    const updates = revisions.get(event.youngId) ?? [];
    // During rollout the old Worker may have already recorded part of this
    // history. Never discard reversals that start at the observed state. A
    // legacy read also cannot have covered the new eligibility/host fields.
    const seen =
      updates.length &&
      subscription.observedRevision > 0 &&
      projectedState(updates[0].previous) !== subscription.observedState
        ? updates.findIndex(
            (change) =>
              projectedState(change.current) === subscription.observedState,
          )
        : -1;
    const history: EventChange["history"] = [];
    let checkpoint = subscription.observedState;
    for (const [i, change] of updates.entries()) {
      const { current, previous, recordedAt, revision } = change;
      let body: string;
      if (revision === 0) {
        // Only favorites present at migration can see this checkpoint.
        checkpoint = projectedState(current);
        if (seen >= 0 || checkpoint === subscription.observedState) continue;
        body = youngEventChangeBody(
          subscription.observedState,
          checkpoint,
          current.sourceMissing,
        );
      } else {
        const projected = projectedChange(previous, current, i <= seen);
        checkpoint = projected.state;
        body = projected.body;
      }
      if (body) history.push({ name: current.name, body, at: recordedAt });
    }
    if (history.length) {
      changes.push({
        youngId: event.youngId,
        state: checkpoint,
        title: event.name,
        signupExpiry: youngSignupReminderExpiry(event),
        history,
        reminderKeys: candidates.map((item) => reminderKey(item.kind, item.at)),
      });
    } else if (youngSignupRemindersBlocked(event, now)) {
      // Time alone can invalidate a previously open registration.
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
  if (changes.length) await recordEventChanges(tx, userId, changes);
  await advanceCursors(tx, userId, pending);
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
  // Don't wait for tomorrow's digest if that could miss a real deadline.
  const nextSweep = addShanghaiTime(
    addShanghaiTime(dayEnd, 1, "day"),
    10,
    "minute",
  );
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
      WITH legacy AS (
        SELECT "organizerId", "createdAt" FROM "UserYoungOrganizerSubscription"
        WHERE "userId" = ${userId}
      ), school_favorites AS (
        SELECT f."sourceId", f."createdAt", COALESCE(o.name, f.name) AS name
        FROM "UserYoungSchoolOrganizerFavorite" f
        LEFT JOIN "YoungOrganization" o ON o."sourceId" = f."sourceId"
        WHERE f."userId" = ${userId}
      ), eligible_events AS (
        SELECT id, "youngId", name, "startAt", "departmentId", "organizerId", "createdAt",
               "createdAt" >= ${dayEnd} AS early
        FROM "YoungEvent"
        WHERE (EXISTS (SELECT 1 FROM school_favorites) OR EXISTS (SELECT 1 FROM legacy))
          AND "createdAt" >= ${dayStart} AND "createdAt" <= ${now}
          AND NOT "sourceMissing" AND "startAt" >= ${now}
          AND ("createdAt" < ${dayEnd} OR "startAt" <= ${nextSweep}
            OR ("requiresSignup" IS DISTINCT FROM false
                AND "signupStatusCode" IS DISTINCT FROM '28' AND status IS DISTINCT FROM '报名已结束'
                AND "applyEndAt" > ${now} AND "applyEndAt" <= ${nextSweep}))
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
      ), legacy_matches AS (
        SELECT e.* FROM legacy f JOIN eligible_events e ON e."organizerId" = f."organizerId"
        WHERE e."createdAt" > f."createdAt" AND NOT EXISTS (
          SELECT 1 FROM "YoungNotification" n
          WHERE n."userId" = ${userId} AND n.kind = 'organizer_digest' AND n."youngId" = e."youngId"
        )
      ), ranked AS (
        SELECT e."organizerId", e.name, row_number() OVER (
          PARTITION BY e."organizerId" ORDER BY e."startAt", e."youngId"
        ) AS position
        FROM legacy_matches e WHERE NOT e.early
      )
      SELECT r."organizerId", NULL AS "youngId", o.name AS title, count(*) AS total,
             array_agg(r.name ORDER BY r.position) FILTER (WHERE r.position <= 10) AS names,
             ARRAY[]::text[] AS "schoolOrganizerSourceIds"
      FROM ranked r
      JOIN "YoungOrganizer" o ON o.id = r."organizerId"
      GROUP BY r."organizerId", o.name
      UNION ALL
      SELECT e."organizerId", e."youngId", e.name, 1, ARRAY[o.name], ARRAY[]::text[]
      FROM legacy_matches e JOIN "YoungOrganizer" o ON o.id = e."organizerId"
      WHERE e.early AND NOT EXISTS (SELECT 1 FROM school_matches m WHERE m."youngId"=e."youngId")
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
        ? organizerId
          ? `organizer-event:${organizerId}:${youngId}`
          : `school-organizer:${youngId}`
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
