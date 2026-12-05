import { getCatalogDetailCacheRevision } from "@/features/catalog/server/catalog-detail-cache-revision";
import type { AppLocale } from "@/i18n/config";
import { sha256Base64Url } from "@/lib/crypto/web-crypto";
import type { PublicRuntimeCacheAnalyticsNamespace } from "@/lib/metrics/analytics-engine";
import { getCloudflareRuntimeContext } from "@/lib/ports/runtime";
import {
  cachedPublicRuntimeData,
  publicRuntimeCacheKey,
} from "@/lib/public-runtime-cache";

const responseReadsKey = Symbol("public-catalog-response-reads");

/** The HTTP response cache owns freshness for public pages and navigation. */
export function readPublicCatalogResponseData<T>(
  namespace: string,
  key: string,
  load: () => Promise<T>,
): Promise<T> | undefined {
  const context = getCloudflareRuntimeContext();
  if (!context?.request?.publicResponse) return undefined;
  let reads = context.cache.get(responseReadsKey) as
    | Map<string, Promise<unknown>>
    | undefined;
  if (!reads) {
    reads = new Map();
    context.cache.set(responseReadsKey, reads);
  }
  const requestKey = JSON.stringify([namespace, key]);
  const existing = reads.get(requestKey) as Promise<T> | undefined;
  if (existing) return existing;
  const result = Promise.resolve()
    .then(load)
    .catch((error) => {
      reads.delete(requestKey);
      throw error;
    });
  reads.set(requestKey, result);
  return result;
}

const HOUR_MS = 3_600_000;

/** L1 isolate + colo Cache API TTL for revision-scoped public catalog data. */
export const PUBLIC_CATALOG_RUNTIME_CACHE_TTL_MS = 24 * HOUR_MS;

/** Cross-PoP KV TTL for catalog list, metadata, search, and sitemap caches. */
export const PUBLIC_CATALOG_KV_CACHE_TTL_MS = 24 * HOUR_MS;

const PUBLIC_CATALOG_COLO_CACHE_PATH =
  "/_life-ustc-internal-cache/catalog-runtime/v2";

export async function buildPublicCatalogRuntimeCacheOptions(input: {
  cacheKey: string;
  namespace: PublicRuntimeCacheAnalyticsNamespace;
  origin: string;
}) {
  // Canonical filters can exceed KV's key limit, especially after Unicode
  // query encoding. Hash the complete key once for all three cache layers.
  const [revision, digest] = await Promise.all([
    getCatalogDetailCacheRevision(),
    sha256Base64Url(input.cacheKey),
  ]);
  return {
    coloCacheKey: new URL(
      `${PUBLIC_CATALOG_COLO_CACHE_PATH}/${encodeURIComponent(revision)}/${encodeURIComponent(input.namespace)}/${digest}`,
      input.origin,
    ).toString(),
    kvCacheKey: `list:v2:${revision}:${input.namespace}:${digest}`,
    kvTtlMs: PUBLIC_CATALOG_KV_CACHE_TTL_MS,
  };
}

export async function cachedCatalogRuntimeData<T>(
  namespace: PublicRuntimeCacheAnalyticsNamespace,
  cacheKey: string,
  origin: string,
  load: () => Promise<T>,
  options: {
    shouldCacheResult?: (result: T) => boolean;
    ttlMs?: number;
  } = {},
) {
  const responseRead = readPublicCatalogResponseData(namespace, cacheKey, load);
  if (responseRead) return responseRead;
  const ttlMs = options.ttlMs ?? PUBLIC_CATALOG_RUNTIME_CACHE_TTL_MS;
  const cacheOptions = await buildPublicCatalogRuntimeCacheOptions({
    cacheKey,
    namespace,
    origin,
  });
  return cachedPublicRuntimeData(
    namespace,
    cacheOptions.kvCacheKey,
    ttlMs,
    load,
    {
      ...cacheOptions,
      // A cold Young list is cheaper to query than to fetch from cross-region KV.
      // Keep its revision-scoped isolate and colo copies.
      kvCacheKey:
        namespace === "catalog:young-events-list"
          ? undefined
          : cacheOptions.kvCacheKey,
      kvTtlMs: ttlMs,
      shouldCacheResult: options.shouldCacheResult,
    },
  );
}

export async function cachedCatalogListRuntimeData<T>(
  namespace: PublicRuntimeCacheAnalyticsNamespace,
  origin: string,
  searchParams: URLSearchParams,
  load: () => Promise<T>,
) {
  const cacheKey = publicRuntimeCacheKey(namespace, searchParams);
  return cachedCatalogRuntimeData(namespace, cacheKey, origin, load);
}

export function catalogListCacheNamespace(
  kind: "courses" | "sections" | "teachers",
  locale: AppLocale,
  scope: "page",
): PublicRuntimeCacheAnalyticsNamespace {
  return `${scope}:${kind}-list:${locale}`;
}
