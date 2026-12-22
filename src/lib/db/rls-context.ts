import { AsyncLocalStorage } from "node:async_hooks";
import type { Prisma } from "@/generated/prisma/client";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import { recordWorkspaceRouteDbContext } from "@/lib/log/workspace-route-attribution";

type UserRlsContext = {
  afterCommit: (() => void)[];
  locale?: string;
  tx: Prisma.TransactionClient;
  userId: string;
};

type TransactionStarter = {
  $transaction<T>(
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T>;
};

const userRlsStorage = new AsyncLocalStorage<UserRlsContext>();

export function getUserRlsTransactionClient() {
  return userRlsStorage.getStore()?.tx;
}

export function getUserRlsContextLocale() {
  return userRlsStorage.getStore()?.locale;
}

/** Nested reads reuse their caller's transaction. Only the outer commit can publish its effects. */
export function afterUserDbCommit(action: () => void) {
  const context = userRlsStorage.getStore();
  if (!context) throw new Error("A user transaction is required");
  context.afterCommit.push(action);
}

export function normalizeRlsUserId(userId: string) {
  const normalized = userId.trim();
  if (!normalized) throw new Error("RLS user ID is required");
  return normalized;
}

export async function bindRlsUser(
  tx: Prisma.TransactionClient,
  normalizedUserId: string,
) {
  await tx.$queryRaw`SELECT set_config('app.user_id', ${normalizedUserId}, true)`;
}

export async function runWithUserRlsContext<T>(
  client: TransactionStarter,
  userId: string,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
  locale?: string,
) {
  const normalizedUserId = normalizeRlsUserId(userId);

  const active = userRlsStorage.getStore();
  if (active) {
    if (active.userId !== normalizedUserId) {
      throw new Error("Cannot change RLS user inside an active transaction");
    }
    if (locale !== undefined && active.locale !== locale) {
      throw new Error("Cannot change locale inside an active RLS transaction");
    }
    return action(active.tx);
  }

  const transactionStartMs = monotonicNowMs();
  const afterCommit: (() => void)[] = [];
  const result = await client.$transaction(async (tx) => {
    await bindRlsUser(tx, normalizedUserId);
    recordWorkspaceRouteDbContext(elapsedMs(transactionStartMs));
    return userRlsStorage.run(
      { afterCommit, locale, tx, userId: normalizedUserId },
      () => action(tx),
    );
  });
  for (const publish of afterCommit) publish();
  return result;
}
