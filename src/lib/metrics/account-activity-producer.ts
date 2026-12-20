import { Buffer } from "node:buffer";
import {
  type CloudflareQueue,
  getCloudflareRuntimeContext,
} from "@/lib/adapters/cloudflare-runtime";
import { afterUserDbCommit } from "@/lib/db/rls-context";
import { getSafeErrorName } from "@/lib/log/safe-error-name";

type AccountActivityType = "activity" | "account.created" | "account.deleted";
type AccountActivityMessage = {
  type: AccountActivityType;
  accountKey: string;
  occurredAt: number;
};

const MAX_QUEUE_MESSAGES = 100;
const encoder = new TextEncoder();
let cachedKey: { secret: string; key: CryptoKey } | undefined;

async function importSigningKey(secret: string) {
  if (cachedKey?.secret === secret) return cachedKey.key;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  cachedKey = { secret, key };
  return key;
}

async function signAccountKey(key: CryptoKey, userId: string) {
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`life-ustc.account-activity.v1:${userId}`),
  );
  return Buffer.from(signature).toString("hex");
}

async function toMessage(
  key: CryptoKey,
  type: AccountActivityType,
  [userId, occurredAt]: [string, number],
): Promise<AccountActivityMessage> {
  return {
    type,
    accountKey: await signAccountKey(key, userId),
    occurredAt,
  };
}

async function writeAccountActivity(
  queue: CloudflareQueue,
  secret: string,
  type: AccountActivityType,
  observations: ReadonlyMap<string, number>,
) {
  const key = await importSigningKey(secret);
  const entries = [...observations];
  for (let offset = 0; offset < entries.length; offset += MAX_QUEUE_MESSAGES) {
    const messages = await Promise.all(
      entries
        .slice(offset, offset + MAX_QUEUE_MESSAGES)
        .map((entry) => toMessage(key, type, entry)),
    );
    if (typeof queue.sendBatch === "function" && messages.length > 1) {
      await queue.sendBatch(messages.map((body) => ({ body })));
    } else {
      for (const message of messages) await queue.send(message);
    }
  }
}

function accountActivityKey(value: unknown) {
  const secret = typeof value === "string" ? value.trim() : "";
  return secret.length >= 64 ? secret : undefined;
}

export async function getAccountActivityDeletionKey(userId: string) {
  const secret = accountActivityKey(
    getCloudflareRuntimeContext()?.env?.ACCOUNT_ACTIVITY_KEY,
  );
  if (secret) return signAccountKey(await importSigningKey(secret), userId);
}

export function getAccountActivityPublisher() {
  const context = getCloudflareRuntimeContext();
  const schedule = context?.scheduleTask;
  const queue = context?.env?.ACCOUNT_ACTIVITY_QUEUE;
  const secret = accountActivityKey(context?.env?.ACCOUNT_ACTIVITY_KEY);
  if (!schedule || !queue || typeof queue.send !== "function" || !secret) {
    return undefined;
  }
  return (
    type: AccountActivityType,
    observations: ReadonlyMap<string, number>,
  ) => {
    if (observations.size === 0) return;
    const task = writeAccountActivity(queue, secret, type, observations).catch(
      (error: unknown) => {
        console.warn(
          JSON.stringify({
            event: "account-activity.enqueue-failed",
            type,
            count: observations.size,
            errorName: getSafeErrorName(error),
          }),
        );
      },
    );
    try {
      schedule(task);
    } catch {
      // Queue publication is best-effort and must preserve the business result.
    }
  };
}

export function recordAccountActivityLifecycle(
  type: Exclude<AccountActivityType, "activity">,
  userId: string,
) {
  getAccountActivityPublisher()?.(type, new Map([[userId, Date.now()]]));
}

export type FavoriteChange = {
  type: "favorite.change";
  kind: "section" | "event" | "organizer";
  action: "add" | "remove";
  quantity: number;
  occurredAt: number;
};

/** Count confirmed item changes, including bulk writes, only after the outer commit. */
export function recordFavoriteChange(
  kind: FavoriteChange["kind"],
  action: FavoriteChange["action"],
  quantity: number,
) {
  if (quantity === 0) return;
  const context = getCloudflareRuntimeContext();
  const queue = context?.env?.ACCOUNT_ACTIVITY_QUEUE;
  const schedule = context?.scheduleTask;
  if (!queue || !schedule) return;
  afterUserDbCommit(() => {
    const send = async () => {
      await queue.send({
        type: "favorite.change",
        kind,
        action,
        quantity,
        occurredAt: Date.now(),
      } satisfies FavoriteChange);
    };
    try {
      schedule(
        send().catch(() => {
          console.warn(
            JSON.stringify({
              event: "favorite.change.enqueue-failed",
              kind,
              action,
            }),
          );
        }),
      );
    } catch {
      // A closed execution context cannot turn a committed write into a failure.
    }
  });
}
