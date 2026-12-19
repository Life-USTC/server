import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import type { PrismaClient } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import { RUNTIME_DATABASE_POOL_CAPACITY } from "@/lib/db/runtime-pool-capacity";
import { refreshPersonalReminders } from "./reminder-settings";
import { refreshWorkspaceNotifications } from "./workspace-notification-service";

/** The maintenance client only discovers recipients; all user writes use RLS. */
export async function runWorkspaceNotificationCron(
  client: PrismaClient,
  now = new Date(),
  personalOnly = false,
) {
  let after: string | undefined;
  let processed = 0;
  while (true) {
    const users = personalOnly
      ? await client.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM public.list_due_reminder_recipients(${after ?? null},100,${now}::timestamp)
    `
      : await client.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM public.list_workspace_notification_recipients(${after ?? null}, 100, ${now}::timestamp)
    `;
    if (!users.length) break;
    for (
      let offset = 0;
      offset < users.length;
      offset += RUNTIME_DATABASE_POOL_CAPACITY
    ) {
      // Every owner starts a transaction on the same request-scoped app pool.
      // Drain admitted owners before propagating failure or releasing runtime IO.
      const results = await Promise.allSettled(
        users
          .slice(offset, offset + RUNTIME_DATABASE_POOL_CAPACITY)
          .map((user) =>
            personalOnly
              ? withUserDbContext(user.id, async (tx) => {
                  await lockYoungSubscriptionUser(tx, user.id);
                  await refreshPersonalReminders(tx, now);
                })
              : refreshWorkspaceNotifications(user.id, now),
          ),
      );
      for (const result of results) {
        if (result.status === "rejected") throw result.reason;
      }
    }
    processed += users.length;
    after = users[users.length - 1].id;
  }
  if (!personalOnly)
    await client.$queryRaw`SELECT public.prune_workspace_notification_changes()`;
  return { processed };
}
