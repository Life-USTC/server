import type { CloudflareKVNamespace } from "@/lib/ports/runtime";
import type { CachePolicy } from "./cache-policy";

/** Storage middleware shared by public reads, weather snapshots, and user ICS. */
export function readKvJson<T>(
  namespace: CloudflareKVNamespace,
  key: string,
  policy: CachePolicy,
) {
  return namespace.get<T>(key, { cacheTtl: policy.edgeSeconds, type: "json" });
}

export function readKvStream<M>(
  namespace: CloudflareKVNamespace,
  key: string,
  policy: CachePolicy,
) {
  if (!namespace.getWithMetadata)
    throw new TypeError("KV metadata reads are unavailable");
  return namespace.getWithMetadata<M>(key, {
    cacheTtl: policy.edgeSeconds,
    type: "stream",
  });
}

export function writeKvJson(
  namespace: CloudflareKVNamespace,
  key: string,
  value: unknown,
  policy: CachePolicy,
  metadata?: object,
) {
  return writeKvSerialized(
    namespace,
    key,
    JSON.stringify(value),
    policy,
    metadata,
  );
}

export function writeKvSerialized(
  namespace: CloudflareKVNamespace,
  key: string,
  value: string,
  policy: CachePolicy,
  metadata?: object,
) {
  return namespace.put(key, value, {
    expirationTtl: policy.retainSeconds,
    ...(metadata === undefined ? {} : { metadata }),
  });
}

export function deleteKvValue(namespace: CloudflareKVNamespace, key: string) {
  return namespace.delete(key);
}

/** Control markers must not expire back into a previously used generation. */
export function writeKvControl(
  namespace: CloudflareKVNamespace,
  key: string,
  value: unknown,
) {
  return namespace.put(key, JSON.stringify(value));
}
