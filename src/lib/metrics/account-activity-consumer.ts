import { logAppEvent } from "@/lib/log/app-logger";
import type { FavoriteChange } from "./account-activity-producer";

export type ActivityMessage = {
  type: "activity" | "account.created" | "account.deleted";
  accountKey: string;
  occurredAt: number;
};

type UsageEvent = ActivityMessage | (FavoriteChange & { messageId: string });

type ActivityQueueBatch = {
  messages: readonly { id: string; body: unknown }[];
  ackAll(): void;
};

type ActivityStatement = {
  bind(...values: (string | number)[]): ActivityStatement;
};

export type ActivityDatabase = {
  prepare(sql: string): ActivityStatement;
  batch(statements: ActivityStatement[]): Promise<{ success: boolean }[]>;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_EVENT_AGE_MS = 30 * DAY_MS;
const MAX_CLOCK_SKEW_MS = 5_000;
// Tombstones must outlive any delivery still eligible to create activity.
const RETENTION_MS = 35 * DAY_MS;
const RETENTION_BATCH_SIZE = 500;
const ACCOUNT_KEY = /^[0-9a-f]{64}$/u;

const UPSERT_DELETIONS = `
  INSERT INTO account_activity (account_key, deleted_at)
  SELECT value ->> '$.accountKey' AS account_key, MAX(value ->> '$.occurredAt')
  FROM json_each(?)
  WHERE value ->> '$.type' = 'account.deleted'
  GROUP BY account_key
  ON CONFLICT (account_key) DO UPDATE
    SET last_seen_at = NULL, deleted_at = excluded.deleted_at
    WHERE account_activity.deleted_at IS NULL
       OR excluded.deleted_at > account_activity.deleted_at
`;

const UPSERT_ACTIVITY = `
  INSERT INTO account_activity (account_key, last_seen_at)
  SELECT value ->> '$.accountKey' AS account_key, MAX(value ->> '$.occurredAt')
  FROM json_each(?)
  WHERE value ->> '$.type' = 'activity'
  GROUP BY account_key
  ON CONFLICT (account_key) DO UPDATE
    SET last_seen_at = excluded.last_seen_at
    WHERE account_activity.deleted_at IS NULL
      AND excluded.last_seen_at > account_activity.last_seen_at
`;

// Use the original event day even when the rolling last_seen_at is newer.
// Joining after tombstones have been applied excludes deleted accounts.
const INSERT_ACTIVITY_DAYS = `
  INSERT INTO account_activity_day (day, account_key)
  SELECT ((e.value ->> '$.occurredAt') + 28800000) / 86400000, a.account_key
  FROM json_each(?) AS e
  JOIN account_activity AS a ON a.account_key = (e.value ->> '$.accountKey')
  WHERE e.value ->> '$.type' = 'activity' AND a.deleted_at IS NULL
  ON CONFLICT DO NOTHING
`;

const INSERT_FAVORITE_CHANGES = `
  INSERT INTO favorite_change (message_id, kind, action, quantity, occurred_at)
  SELECT value ->> '$.messageId', value ->> '$.kind', value ->> '$.action',
         value ->> '$.quantity', value ->> '$.occurredAt'
  FROM json_each(?) WHERE value ->> '$.type' = 'favorite.change'
  ON CONFLICT (message_id) DO NOTHING
`;

const UPSERT_LIFECYCLE = `
  INSERT INTO account_lifecycle (account_key, kind, occurred_at)
  SELECT value ->> '$.accountKey' AS account_key,
         value ->> '$.type' AS kind,
         MIN(value ->> '$.occurredAt')
  FROM json_each(?)
  WHERE value ->> '$.type' IN ('account.created', 'account.deleted')
  GROUP BY account_key, kind
  ON CONFLICT (account_key, kind) DO UPDATE
    SET occurred_at = excluded.occurred_at
    WHERE excluded.occurred_at < account_lifecycle.occurred_at
`;

function parseMessage(
  body: unknown,
  messageId: string,
  now: number,
): UsageEvent | null {
  if (typeof body !== "object" || body === null) return null;
  const { type, occurredAt } = body as Partial<UsageEvent>;
  if (
    typeof occurredAt !== "number" ||
    !Number.isSafeInteger(occurredAt) ||
    occurredAt <= 0 ||
    occurredAt < now - MAX_EVENT_AGE_MS ||
    occurredAt > now + MAX_CLOCK_SKEW_MS
  ) {
    return null;
  }
  if (type === "favorite.change") {
    const { kind, action, quantity } = body as Partial<FavoriteChange>;
    if (
      (kind !== "section" && kind !== "event" && kind !== "organizer") ||
      (action !== "add" && action !== "remove") ||
      typeof quantity !== "number" ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      !messageId
    )
      return null;
    return {
      type,
      messageId,
      kind,
      action,
      quantity,
      occurredAt: Math.min(occurredAt, now),
    };
  }
  const { accountKey } = body as Partial<ActivityMessage>;
  if (
    (type !== "activity" &&
      type !== "account.created" &&
      type !== "account.deleted") ||
    typeof accountKey !== "string" ||
    !ACCOUNT_KEY.test(accountKey)
  )
    return null;
  return { type, accountKey, occurredAt: Math.min(occurredAt, now) };
}

export async function storeAccountActivity(
  database: ActivityDatabase,
  events: readonly UsageEvent[],
) {
  if (events.length === 0) return;
  // Keep deletion first so stale activity in the same batch stays blocked.
  const json = JSON.stringify(events);
  const statements: ActivityStatement[] = [];
  if (events.some(({ type }) => type === "account.deleted")) {
    statements.push(database.prepare(UPSERT_DELETIONS).bind(json));
  }
  if (events.some(({ type }) => type === "activity")) {
    statements.push(database.prepare(UPSERT_ACTIVITY).bind(json));
    statements.push(database.prepare(INSERT_ACTIVITY_DAYS).bind(json));
  }
  if (
    events.some(
      ({ type }) => type === "account.created" || type === "account.deleted",
    )
  ) {
    statements.push(database.prepare(UPSERT_LIFECYCLE).bind(json));
  }
  if (events.some(({ type }) => type === "favorite.change")) {
    statements.push(database.prepare(INSERT_FAVORITE_CHANGES).bind(json));
  }
  await commitUsageBatch(database, statements);
}

export async function commitUsageBatch(
  database: ActivityDatabase,
  statements: ActivityStatement[],
) {
  const results = await database.batch(statements);
  if (
    results.length !== statements.length ||
    results.some((result) => !result.success)
  ) {
    throw new Error("Product usage batch did not commit");
  }
}

export async function consumeAccountActivity(
  batch: ActivityQueueBatch,
  database: ActivityDatabase,
): Promise<{ outcome: "partial" | "success" }> {
  const now = Date.now();
  const events: UsageEvent[] = [];
  for (const message of batch.messages) {
    const event = parseMessage(message.body, message.id, now);
    if (event) events.push(event);
  }

  await storeAccountActivity(database, events);

  const invalid = batch.messages.length - events.length;
  if (invalid > 0) {
    logAppEvent("warn", "observability.account-activity.invalid", {
      event: "observability.account-activity.invalid",
      invalidMessageCount: invalid,
    });
  }
  batch.ackAll();
  return { outcome: invalid > 0 ? "partial" : "success" };
}

export async function maintainAccountActivity(database: ActivityDatabase) {
  const cutoff = Date.now() - RETENTION_MS;
  await commitUsageBatch(database, [
    database
      .prepare(`
        DELETE FROM account_activity_day
        WHERE (day, account_key) IN (
          SELECT day, account_key FROM account_activity_day
          WHERE day < (? + 28800000) / 86400000 ORDER BY day LIMIT ?
        )
      `)
      .bind(cutoff, RETENTION_BATCH_SIZE),
    database
      .prepare(`
        DELETE FROM favorite_change WHERE message_id IN (
          SELECT message_id FROM favorite_change WHERE occurred_at < ?
          ORDER BY occurred_at LIMIT ?
        )
      `)
      .bind(cutoff, RETENTION_BATCH_SIZE),
    database
      .prepare(`
        DELETE FROM account_activity
        WHERE account_key IN (
          SELECT account_key FROM account_activity
          WHERE deleted_at IS NULL AND last_seen_at < ?
          ORDER BY last_seen_at LIMIT ?
        )
      `)
      .bind(cutoff, RETENTION_BATCH_SIZE),
    database
      .prepare(`
        DELETE FROM account_activity
        WHERE account_key IN (
          SELECT account_key FROM account_activity
          WHERE deleted_at < ?
          ORDER BY deleted_at LIMIT ?
        )
      `)
      .bind(cutoff, RETENTION_BATCH_SIZE),
    database
      .prepare(`
        DELETE FROM account_lifecycle
        WHERE (account_key, kind) IN (
          SELECT account_key, kind FROM account_lifecycle WHERE occurred_at < ?
          ORDER BY occurred_at LIMIT ?
        )
      `)
      .bind(cutoff, RETENTION_BATCH_SIZE),
  ]);
}
