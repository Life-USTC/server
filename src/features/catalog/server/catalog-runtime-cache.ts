import { getCatalogDetailCacheRevision } from "@/features/catalog/server/catalog-detail-cache-revision";
import { cacheKey } from "@/lib/cache/cache-key";
import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import { sha256Base64Url } from "@/lib/crypto/web-crypto";
import type { PublicRuntimeCacheAnalyticsNamespace } from "@/lib/metrics/analytics-engine";
import { cachedPublicRuntimeData } from "@/lib/public-runtime-cache";

/** L1 isolate + colo Cache API TTL for generation-scoped public catalog data. */
export const PUBLIC_CATALOG_RUNTIME_CACHE_TTL_MS =
  CACHE_POLICIES.catalog.freshSeconds * 1000;

/** Retention for generation-scoped public catalog KV entries. */
export const PUBLIC_CATALOG_KV_CACHE_TTL_MS =
  CACHE_POLICIES.catalog.retainSeconds * 1000;

const PUBLIC_CATALOG_COLO_CACHE_PATH =
  "/_life-ustc-internal-cache/catalog-runtime/v2";

async function buildPublicCatalogRuntimeCacheOptions(input: {
  cacheKey: string;
  namespace: PublicRuntimeCacheAnalyticsNamespace;
  origin: string;
}) {
  // Bound the identity for every layer, even for long Unicode filters.
  const [generation, digest] = await Promise.all([
    getCatalogDetailCacheRevision(),
    sha256Base64Url(input.cacheKey),
  ]);
  const revision = generation ?? "disabled";
  return {
    cacheEnabled: generation !== null,
    coloCacheKey: new URL(
      `${PUBLIC_CATALOG_COLO_CACHE_PATH}/${encodeURIComponent(revision)}/${encodeURIComponent(input.namespace)}/${digest}`,
      input.origin,
    ).toString(),
    key: cacheKey("catalog", "query", revision, input.namespace, digest),
  };
}

export async function cachedCatalogRuntimeData<T>(
  namespace: PublicRuntimeCacheAnalyticsNamespace,
  cacheKey: string,
  origin: string,
  load: () => Promise<T>,
  options: {
    cacheInKv?: boolean;
    shouldCacheResult?: (result: T) => boolean;
    ttlMs?: number;
  } = {},
) {
  const ttlMs = options.ttlMs ?? PUBLIC_CATALOG_RUNTIME_CACHE_TTL_MS;
  const cacheOptions = await buildPublicCatalogRuntimeCacheOptions({
    cacheKey,
    namespace,
    origin,
  });
  if (!cacheOptions.cacheEnabled) {
    recordPublicDataDeadline(Date.now() + ttlMs);
    return load();
  }
  return cachedPublicRuntimeData(namespace, cacheOptions.key, ttlMs, load, {
    coloCacheKey: cacheOptions.coloCacheKey,
    cacheInKv: options.cacheInKv,
    shouldCacheResult: options.shouldCacheResult,
  });
}
