import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import {
  advanceCursors,
  type PendingChange,
  pendingChanges,
} from "@/features/workspace/server/notification-changes";
import { acknowledgeNotification } from "@/features/workspace/server/notification-receipt";
import { Prisma, type YoungNotification } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import { afterUserDbCommit } from "@/lib/db/rls-context";
import { type PageRow, selectPageSql } from "@/lib/db/sql-page";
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

export async function refreshYoungInbox(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
  pending: PendingChange<YoungProjection>[],
) {
  const revisions = new Map<string, typeof pending>();
  for (const change of pending) {
    const rows = revisions.get(change.entity) ?? [];
    rows.push(change);
    revisions.set(change.entity, rows);
  }
  const subscriptions = revisions.size
    ? await tx.userYoungEventSubscription.findMany({
        where: { userId, youngId: { in: [...revisions.keys()] } },
        select: { youngId: true, observedState: true, observedRevision: true },
      })
    : [];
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
  if (changes.length) {
    await tx.$executeRaw`SELECT public.record_young_notification_changes(${JSON.stringify(changes)}::jsonb)`;
  }
  await tx.$executeRaw`SELECT public.refresh_young_reminders(${now}::timestamp)`;
  return changes.length > 0;
}

type ActivityNotice = Pick<
  YoungNotification,
  | "id"
  | "youngId"
  | "organizerId"
  | "kind"
  | "title"
  | "body"
  | "createdAt"
  | "readAt"
  | "expiresAt"
>;

export async function listYoungNotifications(
  userId: string,
  input: PaginationInput & { unread?: boolean } = {},
  now = new Date(),
) {
  const pagination = normalizePagination(input);
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const pending = await pendingChanges(tx, userId, "young");
    const changed = await refreshYoungInbox(tx, userId, now, pending.young);
    await advanceCursors(tx, userId, pending.all);
    if (changed) {
      afterUserDbCommit(() =>
        scheduleInvalidateUserCalendarExportCache(userId),
      );
    }
    // Acknowledgements may commit without taking the refresh lock. Count
    // and page in one statement, including the page past the last notice.
    const rows = await tx.$queryRaw<PageRow<ActivityNotice>[]>(
      selectPageSql(
        Prisma.sql`SELECT * FROM public.visible_young_notifications(${now}::timestamp, ${input.unread ?? false})`,
        Prisma.sql`p."createdAt" DESC, p.id DESC`,
        pagination,
      ),
    );
    const data = rows.flatMap(({ total, ...item }) =>
      item.id === null ? [] : [item],
    );
    return buildPaginatedResponse(
      data,
      pagination.page,
      pagination.pageSize,
      Number(rows[0].total),
    );
  });
}

export async function readYoungNotification(userId: string, id: string) {
  // The dedicated activity endpoint also accepts the owner's archived notices.
  return withUserDbContext(userId, async (tx) => ({
    id,
    success: await acknowledgeNotification(
      tx,
      "young",
      userId,
      id,
      new Date(),
      Prisma.sql`true`,
    ),
  }));
}
