import { logAppEvent } from "@/lib/log/app-logger";

export type ActivityMessage = {
  type: "activity" | "account.created" | "account.deleted";
  accountKey: string;
  occurredAt: number;
};

type ActivityQueueBatch = {
  messages: readonly { body: unknown }[];
  ackAll(): void;
};

type ActivityStatement = {
  bind(...values: (string | number)[]): ActivityStatement;
};

type ActivityDatabase = {
  prepare(sql: string): ActivityStatement;
  batch(statements: ActivityStatement[]): Promise<{ success: boolean }[]>;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_EVENT_AGE_MS = 30 * DAY_MS;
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

function parseMessage(body: unknown, now: number): ActivityMessage | null {
  if (typeof body !== "object" || body === null) return null;
  const { type, accountKey, occurredAt } = body as Partial<ActivityMessage>;
  if (
    (type !== "activity" &&
      type !== "account.created" &&
      type !== "account.deleted") ||
    typeof accountKey !== "string" ||
    !ACCOUNT_KEY.test(accountKey) ||
    typeof occurredAt !== "number" ||
    !Number.isSafeInteger(occurredAt) ||
    occurredAt <= 0 ||
    occurredAt < now - MAX_EVENT_AGE_MS ||
    occurredAt > now
  ) {
    return null;
  }
  return { type, accountKey, occurredAt };
}

export async function consumeAccountActivity(
  batch: ActivityQueueBatch,
  database: ActivityDatabase,
): Promise<{ outcome: "partial" | "success" }> {
  const now = Date.now();
  const events: ActivityMessage[] = [];
  for (const message of batch.messages) {
    const event = parseMessage(message.body, now);
    if (event) events.push(event);
  }

  if (events.length > 0) {
    // Apply tombstones before observations and commit lifecycle results with
    // activity state. SQL groups the whole batch, using one bind per statement.
    const json = JSON.stringify(events);
    const results = await database.batch([
      database.prepare(UPSERT_DELETIONS).bind(json),
      database.prepare(UPSERT_ACTIVITY).bind(json),
      database.prepare(UPSERT_LIFECYCLE).bind(json),
    ]);
    if (results.some((result) => !result.success)) {
      throw new Error("Account activity batch did not commit");
    }
  }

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
  await database.batch([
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
