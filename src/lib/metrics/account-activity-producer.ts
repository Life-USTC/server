import { Buffer } from "node:buffer";
import {
  type CloudflareQueue,
  getCloudflareAnalyticsEngineDataset,
  getCloudflareRuntimeContext,
} from "@/lib/adapters/cloudflare-runtime";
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

function getPublisherConfig() {
  const context = getCloudflareRuntimeContext();
  const queue = context?.env?.ACCOUNT_ACTIVITY_QUEUE;
  const secret = accountActivityKey(context?.env?.ACCOUNT_ACTIVITY_KEY);
  if (
    !context?.scheduleTask ||
    !queue ||
    typeof queue !== "object" ||
    !("send" in queue) ||
    typeof queue.send !== "function" ||
    !secret
  ) {
    return undefined;
  }
  const database = context.env?.OBSERVABILITY_DB;
  return {
    queue: queue as CloudflareQueue,
    secret,
    schedule: context.scheduleTask,
    replacesLegacy:
      context.env?.OBSERVABILITY_STORAGE === "cloudflare" &&
      typeof database === "object" &&
      database !== null &&
      "batch" in database &&
      typeof database.batch === "function" &&
      Boolean(getCloudflareAnalyticsEngineDataset()),
  };
}

export function usesCloudflareObservability() {
  return getPublisherConfig()?.replacesLegacy === true;
}

export function getAccountActivityPublisher() {
  const config = getPublisherConfig();
  if (!config) return undefined;
  return {
    replacesLegacy: config.replacesLegacy,
    publish(
      type: AccountActivityType,
      observations: ReadonlyMap<string, number>,
    ) {
      if (observations.size === 0) return;
      const task = writeAccountActivity(
        config.queue,
        config.secret,
        type,
        observations,
      ).catch((error: unknown) => {
        console.warn(
          JSON.stringify({
            event: "account-activity.enqueue-failed",
            type,
            count: observations.size,
            errorName: getSafeErrorName(error),
          }),
        );
      });
      try {
        config.schedule(task);
      } catch {
        // Queue publication is best-effort and must preserve the business result.
      }
    },
  };
}

export function recordAccountActivityLifecycle(
  type: Exclude<AccountActivityType, "activity">,
  userId: string,
) {
  getAccountActivityPublisher()?.publish(type, new Map([[userId, Date.now()]]));
}
