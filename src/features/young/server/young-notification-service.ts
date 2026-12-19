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
  projectedChange,
  projectedState,
  type YoungProjection,
  youngEventChangeBody,
} from "./young-notification-state";
import { lockYoungSubscriptionUser } from "./young-subscription-service";

type EventChange = {
  youngId: string;
  state: string;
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
        AS c("youngId" text, state text, steps int)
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
      youngId: true,
      observedState: true,
      observedRevision: true,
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
  for (const subscription of subscriptions) {
    const { youngId } = subscription;
    const updates = revisions.get(youngId) ?? [];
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
    if (history.length) changes.push({ youngId, state: checkpoint, history });
  }
  if (changes.length) await recordEventChanges(tx, userId, changes);
  await advanceCursors(tx, userId, pending);
  await tx.$executeRaw`SELECT public.refresh_young_reminders(${now}::timestamp)`;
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
