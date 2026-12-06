/**
 * Public catalog detail cache: isolate memory → colo Cache API → revision-scoped
 * KV. Callers supply keys and optional result validators; analytics write on
 * hit/miss/error outcomes.
 */
import type { AppLocale } from "@/i18n/config";
import {
  type CloudflareCache,
  getCloudflareCatalogDetailCoreNamespace,
  getCloudflareNamedCache,
  getCloudflareRuntimeTaskScheduler,
  runCloudflareTraceSpan,
} from "@/lib/adapters/cloudflare-runtime";
import { cacheKey as platformCacheKey } from "@/lib/cache/cache-key";
import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { readKvJson, writeKvSerialized } from "@/lib/cache/kv-cache";
import {
  recordPublicDataDeadline,
  withPublicDataDependencies,
} from "@/lib/cache/public-data-freshness";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import {
  type PublicRuntimeCacheAnalyticsNamespace,
  type PublicRuntimeCacheAnalyticsReason,
  writeCacheEventAnalytics,
} from "@/lib/metrics/analytics-engine";

type CacheEntry<T> = {
  expiresAt: number;
  value: Promise<T>;
};

type PublicRuntimeCacheOptions<T> = {
  coloCacheKey?: string;
  kvCacheKey?: string;
  kvTtlMs?: number;
  shouldCacheResult?: (result: T) => boolean;
  validateColoCacheResult?: (result: unknown) => boolean;
};

type RuntimeCacheEnvelope = {
  expiresAt: number;
  schema: string;
  value: unknown;
};

type RuntimeCacheRead<T> =
  | { expiresAt: number; hit: true; outcome: "hit"; value: T }
  | { hit: false; outcome: "error" | "invalid" | "miss" | "unavailable" };

type ColoCacheRead<T> =
  | { expiresAt: number; hit: true; outcome: "hit"; value: T }
  | {
      cache?: CloudflareCache;
      hit: false;
      outcome: "error" | "invalid" | "miss";
      request?: Request;
    };

type RuntimeCacheEvent =
  | "colo_hit"
  | "colo_miss"
  | "colo_read_error"
  | "colo_write_error"
  | "colo_write_complete"
  | "colo_write_skip"
  | "kv_hit"
  | "kv_miss"
  | "kv_read_error"
  | "kv_write_complete"
  | "kv_write_error"
  | "kv_write_skip";

const MAX_ENTRIES = 100;
const PUBLIC_DETAIL_COLO_CACHE_NAME = "life-ustc-public-detail-core-v2";
const PUBLIC_DETAIL_COLO_CACHE_SCHEMA = "catalog-detail-core-v3";
const PUBLIC_DETAIL_COLO_CACHE_PATH =
  "/_life-ustc-internal-cache/catalog-detail-core/v2";
const publicDetailColoCacheKinds = ["course", "section", "teacher"] as const;

export type PublicDetailColoCacheKind =
  (typeof publicDetailColoCacheKinds)[number];

const globalForPublicRuntimeCache = globalThis as typeof globalThis & {
  __lifeUstcPublicRuntimeCache?: Map<string, CacheEntry<unknown>>;
};

export function resetPublicRuntimeCacheForTest() {
  globalForPublicRuntimeCache.__lifeUstcPublicRuntimeCache?.clear();
}

function cacheStore() {
  globalForPublicRuntimeCache.__lifeUstcPublicRuntimeCache ??= new Map();
  return globalForPublicRuntimeCache.__lifeUstcPublicRuntimeCache;
}

function pruneExpired(store: Map<string, CacheEntry<unknown>>, now: number) {
  for (const [key, entry] of store) {
    if (entry.expiresAt <= now) {
      store.delete(key);
    }
  }
}

function pruneOldest(store: Map<string, CacheEntry<unknown>>) {
  while (store.size > MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) return;
    store.delete(oldestKey);
  }
}

function deleteCurrentEntry(
  store: Map<string, CacheEntry<unknown>>,
  key: string,
  value: Promise<unknown>,
) {
  if (store.get(key)?.value === value) {
    store.delete(key);
  }
}

function shortenCurrentEntryExpiry(
  store: Map<string, CacheEntry<unknown>>,
  key: string,
  value: Promise<unknown>,
  expiresAt: number,
) {
  const entry = store.get(key);
  if (entry?.value === value) {
    entry.expiresAt = Math.min(entry.expiresAt, expiresAt);
  }
}

function writeRuntimeCacheEvent(
  event: RuntimeCacheEvent,
  namespace: PublicRuntimeCacheAnalyticsNamespace,
  start: number,
  storeSize: number,
  ttlMs: number,
  reason: PublicRuntimeCacheAnalyticsReason = "none",
) {
  writeCacheEventAnalytics({
    event,
    ioObservedDurationMs: elapsedMs(start),
    namespace,
    reason,
    storeSize,
    ttlMs,
  });
}

function validRuntimeCacheEnvelope(
  value: unknown,
  now: number,
  ttlMs: number,
): value is RuntimeCacheEnvelope {
  if (!value || typeof value !== "object") return false;
  const envelope = value as Partial<RuntimeCacheEnvelope>;
  return (
    envelope.schema === PUBLIC_DETAIL_COLO_CACHE_SCHEMA &&
    typeof envelope.expiresAt === "number" &&
    Number.isSafeInteger(envelope.expiresAt) &&
    envelope.expiresAt > now &&
    envelope.expiresAt <= now + ttlMs &&
    Object.hasOwn(envelope, "value")
  );
}

function validRuntimeCacheResult(
  value: unknown,
  validate: ((result: unknown) => boolean) | undefined,
) {
  try {
    return validate?.(value) ?? true;
  } catch {
    return false;
  }
}

async function readKvCache<T>(
  cacheKey: string,
  ttlMs: number,
  namespace: PublicRuntimeCacheAnalyticsNamespace,
  storeSize: number,
  validateColoCacheResult?: (result: unknown) => boolean,
): Promise<RuntimeCacheRead<T>> {
  const kv = getCloudflareCatalogDetailCoreNamespace();
  if (!kv) return { hit: false, outcome: "unavailable" };

  const start = monotonicNowMs();
  let failureOutcome: "error" | "invalid" = "error";
  try {
    const parsed = await readKvJson<Partial<RuntimeCacheEnvelope>>(
      kv,
      cacheKey,
      CACHE_POLICIES.catalog,
    );
    const now = Date.now();
    if (!parsed || !validRuntimeCacheEnvelope(parsed, now, ttlMs)) {
      const reason =
        parsed === null
          ? "key_missing"
          : parsed?.schema === PUBLIC_DETAIL_COLO_CACHE_SCHEMA &&
              typeof parsed.expiresAt === "number" &&
              Number.isSafeInteger(parsed.expiresAt) &&
              parsed.expiresAt <= now
            ? "entry_expired"
            : "envelope_invalid";
      writeRuntimeCacheEvent(
        "kv_miss",
        namespace,
        start,
        storeSize,
        ttlMs,
        reason,
      );
      return { hit: false, outcome: "miss" };
    }
    if (!validRuntimeCacheResult(parsed.value, validateColoCacheResult)) {
      failureOutcome = "invalid";
      throw new TypeError("Invalid cached result");
    }
    const value = parsed.value as T;
    writeRuntimeCacheEvent("kv_hit", namespace, start, storeSize, ttlMs);
    return { expiresAt: parsed.expiresAt, hit: true, outcome: "hit", value };
  } catch {
    writeRuntimeCacheEvent(
      "kv_read_error",
      namespace,
      start,
      storeSize,
      ttlMs,
      failureOutcome === "invalid" ? "result_invalid" : "none",
    );
    return { hit: false, outcome: failureOutcome };
  }
}

// Both cache layers store the same value but may expire at different times.
function cacheEnvelopeEncoder(value: unknown) {
  let prefix: string | undefined;
  return (expiresAt: number) => {
    prefix ??= JSON.stringify({
      schema: PUBLIC_DETAIL_COLO_CACHE_SCHEMA,
      value,
    }).slice(0, -1);
    return `${prefix},"expiresAt":${JSON.stringify(expiresAt)}}`;
  };
}

function scheduleKvCacheWrite(
  cacheKey: string,
  encode: (expiresAt: number) => string,
  expiresAt: number,
  ttlMs: number,
  namespace: PublicRuntimeCacheAnalyticsNamespace,
  storeSize: number,
) {
  const start = monotonicNowMs();
  const kv = getCloudflareCatalogDetailCoreNamespace();
  const scheduleTask = getCloudflareRuntimeTaskScheduler();
  const remainingTtlMs = expiresAt - Date.now();
  if (!kv) return;
  if (!scheduleTask || remainingTtlMs <= 0) {
    if (!scheduleTask) {
      writeRuntimeCacheEvent(
        "kv_write_error",
        namespace,
        start,
        storeSize,
        ttlMs,
        "scheduler_unavailable",
      );
    }
    return;
  }

  let serialized: string;
  try {
    serialized = encode(expiresAt);
  } catch {
    writeRuntimeCacheEvent(
      "kv_write_error",
      namespace,
      start,
      storeSize,
      ttlMs,
      "response_build_failed",
    );
    return;
  }

  let kvWrite: Promise<void>;
  try {
    kvWrite = writeKvSerialized(kv, cacheKey, serialized, {
      ...CACHE_POLICIES.catalog,
      // KV requires at least 60 seconds of storage; the envelope still rejects
      // the value at its original, possibly earlier data deadline.
      retainSeconds: Math.max(60, Math.ceil(remainingTtlMs / 1_000)),
    });
  } catch {
    writeRuntimeCacheEvent(
      "kv_write_error",
      namespace,
      start,
      storeSize,
      ttlMs,
      "cache_put_rejected",
    );
    return;
  }

  let scheduled = false;
  const write = kvWrite.then(
    () => {
      if (scheduled) {
        writeRuntimeCacheEvent(
          "kv_write_complete",
          namespace,
          start,
          storeSize,
          ttlMs,
        );
      }
    },
    () => {
      if (scheduled) {
        writeRuntimeCacheEvent(
          "kv_write_error",
          namespace,
          start,
          storeSize,
          ttlMs,
          "cache_put_rejected",
        );
      }
    },
  );
  try {
    scheduleTask(write);
    scheduled = true;
  } catch {
    void write;
    writeRuntimeCacheEvent(
      "kv_write_error",
      namespace,
      start,
      storeSize,
      ttlMs,
      "task_scheduling_failed",
    );
  }
}

async function readColoCache<T>(
  cacheKey: string,
  ttlMs: number,
  namespace: PublicRuntimeCacheAnalyticsNamespace,
  storeSize: number,
  validateColoCacheResult?: (result: unknown) => boolean,
): Promise<ColoCacheRead<T>> {
  const start = monotonicNowMs();
  let failureOutcome: "error" | "invalid" = "error";
  let cache: CloudflareCache | undefined;
  let request: Request | undefined;
  try {
    request = new Request(cacheKey, { method: "GET" });
    const cachePromise = getCloudflareNamedCache(PUBLIC_DETAIL_COLO_CACHE_NAME);
    if (!cachePromise) throw new TypeError("Cache API unavailable");
    cache = await cachePromise;
    const response = await cache.match(request);
    if (!response) {
      writeRuntimeCacheEvent("colo_miss", namespace, start, storeSize, ttlMs);
      return { cache, hit: false, outcome: "miss", request };
    }

    const parsed: unknown = await response.json();
    const now = Date.now();
    if (
      response.status !== 200 ||
      !validRuntimeCacheEnvelope(parsed, now, ttlMs)
    ) {
      failureOutcome = "invalid";
      throw new TypeError("Invalid cache envelope");
    }
    if (!validRuntimeCacheResult(parsed.value, validateColoCacheResult)) {
      failureOutcome = "invalid";
      throw new TypeError("Invalid cached result");
    }
    const value = parsed.value as T;
    writeRuntimeCacheEvent("colo_hit", namespace, start, storeSize, ttlMs);
    return { expiresAt: parsed.expiresAt, hit: true, outcome: "hit", value };
  } catch {
    writeRuntimeCacheEvent(
      "colo_read_error",
      namespace,
      start,
      storeSize,
      ttlMs,
    );
    return { cache, hit: false, outcome: failureOutcome, request };
  }
}

function scheduleColoCacheWrite(
  cache: CloudflareCache,
  request: Request,
  encode: (expiresAt: number) => string,
  expiresAt: number,
  ttlMs: number,
  namespace: PublicRuntimeCacheAnalyticsNamespace,
  storeSize: number,
) {
  const start = monotonicNowMs();
  const scheduleTask = getCloudflareRuntimeTaskScheduler();
  const remainingTtlMs = expiresAt - Date.now();
  if (!scheduleTask || remainingTtlMs <= 0) {
    if (!scheduleTask) {
      writeRuntimeCacheEvent(
        "colo_write_error",
        namespace,
        start,
        storeSize,
        ttlMs,
        "scheduler_unavailable",
      );
    }
    return;
  }

  let response: Response;
  try {
    response = new Response(encode(expiresAt), {
      headers: {
        "Cache-Control": `public, max-age=${Math.ceil(remainingTtlMs / 1_000)}`,
        "Content-Type": "application/json; charset=utf-8",
      },
    });
  } catch {
    writeRuntimeCacheEvent(
      "colo_write_error",
      namespace,
      start,
      storeSize,
      ttlMs,
      "response_build_failed",
    );
    return;
  }

  let cacheWrite: Promise<void>;
  try {
    cacheWrite = cache.put(request, response);
  } catch {
    writeRuntimeCacheEvent(
      "colo_write_error",
      namespace,
      start,
      storeSize,
      ttlMs,
      "cache_put_rejected",
    );
    return;
  }

  let scheduled = false;
  const write = cacheWrite.then(
    () => {
      if (scheduled) {
        writeRuntimeCacheEvent(
          "colo_write_complete",
          namespace,
          start,
          storeSize,
          ttlMs,
        );
      }
    },
    () => {
      if (scheduled) {
        writeRuntimeCacheEvent(
          "colo_write_error",
          namespace,
          start,
          storeSize,
          ttlMs,
          "cache_put_rejected",
        );
      }
    },
  );
  try {
    scheduleTask(write);
    scheduled = true;
  } catch {
    void write;
    writeRuntimeCacheEvent(
      "colo_write_error",
      namespace,
      start,
      storeSize,
      ttlMs,
      "task_scheduling_failed",
    );
  }
}

export function publicRuntimeCacheKey(
  prefix: string,
  searchParams: URLSearchParams,
) {
  const normalized = new URLSearchParams(searchParams);
  normalized.sort();
  return `${prefix}:${normalized.toString()}`;
}

export function publicDetailKvCacheKey(
  revision: string,
  kind: PublicDetailColoCacheKind,
  locale: AppLocale,
  id: number,
  shape: string,
) {
  return platformCacheKey("catalog", kind, id, locale, shape, revision);
}

function resolvePublicDetailKvCacheKey(options: {
  coloCacheKey?: string;
  kvCacheKey?: string;
}) {
  if (options.kvCacheKey) return options.kvCacheKey;
  if (!options.coloCacheKey) return undefined;

  try {
    const url = new URL(options.coloCacheKey);
    const parts = url.pathname.split("/").filter(Boolean);
    const versionIndex = parts.indexOf("v2");
    if (versionIndex === -1 || parts.length < versionIndex + 6) {
      return undefined;
    }
    const revision = decodeURIComponent(parts[versionIndex + 1] ?? "");
    const kind = parts[versionIndex + 2];
    const shape = decodeURIComponent(parts[versionIndex + 3] ?? "");
    const locale = parts[versionIndex + 4];
    const id = decodeURIComponent(parts[versionIndex + 5] ?? "");
    if (!revision || !kind || !shape || !locale || !id) return undefined;
    return platformCacheKey("catalog", kind, id, locale, shape, revision);
  } catch {
    return undefined;
  }
}

export function publicDetailColoCacheKey(
  origin: string,
  revision: string,
  kind: PublicDetailColoCacheKind,
  locale: AppLocale,
  id: number,
  shape: string,
) {
  return new URL(
    `${PUBLIC_DETAIL_COLO_CACHE_PATH}/${encodeURIComponent(revision)}/${kind}/${encodeURIComponent(shape)}/${locale}/${encodeURIComponent(String(id))}`,
    origin,
  ).toString();
}

export function cachedPublicRuntimeData<T>(
  analyticsNamespace: PublicRuntimeCacheAnalyticsNamespace,
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
  options: PublicRuntimeCacheOptions<T> = {},
): Promise<T> {
  const now = Date.now();
  const start = monotonicNowMs();
  const store = cacheStore();
  const storeKey = JSON.stringify([analyticsNamespace, key]);

  const existing = store.get(storeKey) as CacheEntry<T> | undefined;
  if (existing && existing.expiresAt > now) {
    // Map iteration is insertion ordered; promote hits without renewing TTL.
    store.delete(storeKey);
    store.set(storeKey, existing);
    writeCacheEventAnalytics({
      event: "hit",
      ioObservedDurationMs: elapsedMs(start),
      namespace: analyticsNamespace,
      storeSize: store.size,
      ttlMs,
    });
    return existing.value.then((result) => {
      recordPublicDataDeadline(existing.expiresAt);
      return result;
    });
  }

  pruneExpired(store, now);

  writeCacheEventAnalytics({
    event: "miss",
    ioObservedDurationMs: elapsedMs(start),
    namespace: analyticsNamespace,
    storeSize: store.size,
    ttlMs,
  });
  const expiresAt = now + ttlMs;
  let resultExpiresAt = expiresAt;
  const initialStoreSize = store.size;
  let value: Promise<T> | undefined;
  value = (async () => {
    const kvCacheKey =
      options.kvCacheKey ?? resolvePublicDetailKvCacheKey(options);
    const kvTtlMs = options.kvTtlMs ?? ttlMs;
    const coloCacheKey = options.coloCacheKey;
    const coloRead = coloCacheKey
      ? await runCloudflareTraceSpan(
          "cache.colo.read",
          {
            "cache.layer": "colo",
            "cache.namespace": analyticsNamespace,
          },
          async (span) => {
            const result = await readColoCache<T>(
              coloCacheKey,
              ttlMs,
              analyticsNamespace,
              initialStoreSize,
              options.validateColoCacheResult,
            );
            span?.setAttribute("cache.outcome", result.outcome);
            return result;
          },
        )
      : undefined;
    if (coloRead?.hit) {
      resultExpiresAt = Math.min(expiresAt, coloRead.expiresAt);
      if (value) {
        shortenCurrentEntryExpiry(store, storeKey, value, coloRead.expiresAt);
      }
      return coloRead.value;
    }

    const kvRead = kvCacheKey
      ? await runCloudflareTraceSpan(
          "cache.kv.read",
          {
            "cache.layer": "kv",
            "cache.namespace": analyticsNamespace,
          },
          async (span) => {
            const result = await readKvCache<T>(
              kvCacheKey,
              kvTtlMs,
              analyticsNamespace,
              initialStoreSize,
              options.validateColoCacheResult,
            );
            span?.setAttribute("cache.outcome", result.outcome);
            return result;
          },
        )
      : undefined;
    if (kvRead?.hit) {
      resultExpiresAt = Math.min(expiresAt, kvRead.expiresAt);
      if (value) {
        shortenCurrentEntryExpiry(store, storeKey, value, kvRead.expiresAt);
      }
      if (coloRead?.cache && coloRead.request) {
        scheduleColoCacheWrite(
          coloRead.cache,
          coloRead.request,
          cacheEnvelopeEncoder(kvRead.value),
          Math.min(expiresAt, kvRead.expiresAt),
          ttlMs,
          analyticsNamespace,
          initialStoreSize,
        );
      }
      return kvRead.value;
    }

    const loadStart = monotonicNowMs();
    let result: T;
    let dependencyDeadline = Infinity;
    try {
      result = await runCloudflareTraceSpan(
        "cache.origin_load",
        {
          "cache.layer": "origin",
          "cache.namespace": analyticsNamespace,
        },
        async (span) => {
          try {
            const loaded = await withPublicDataDependencies(load);
            dependencyDeadline = loaded.deadline ?? Infinity;
            span?.setAttribute("cache.outcome", "success");
            return loaded.value;
          } catch (error) {
            span?.setAttribute("cache.outcome", "error");
            throw error;
          }
        },
      );
      writeCacheEventAnalytics({
        event: "load_success",
        ioObservedDurationMs: elapsedMs(loadStart),
        namespace: analyticsNamespace,
        storeSize: store.size,
        ttlMs,
      });
    } catch (error) {
      writeCacheEventAnalytics({
        event: "load_error",
        ioObservedDurationMs: elapsedMs(loadStart),
        namespace: analyticsNamespace,
        storeSize: store.size,
        ttlMs,
      });
      throw error;
    }
    // A composed value cannot outlive any cached facts read by its loader.
    resultExpiresAt = Math.min(expiresAt, dependencyDeadline);
    if (value)
      shortenCurrentEntryExpiry(store, storeKey, value, resultExpiresAt);
    const retain = options.shouldCacheResult?.(result) ?? true;
    if (!retain) {
      if (value) deleteCurrentEntry(store, storeKey, value);
    } else {
      const resultValid = validRuntimeCacheResult(
        result,
        options.validateColoCacheResult,
      );
      if (resultValid) {
        const encode = cacheEnvelopeEncoder(result);
        const kvTtlMs = options.kvTtlMs ?? ttlMs;
        if (kvCacheKey) {
          scheduleKvCacheWrite(
            kvCacheKey,
            encode,
            Math.min(dependencyDeadline, now + kvTtlMs),
            kvTtlMs,
            analyticsNamespace,
            initialStoreSize,
          );
        }
        if (coloRead?.cache && coloRead.request) {
          scheduleColoCacheWrite(
            coloRead.cache,
            coloRead.request,
            encode,
            resultExpiresAt,
            ttlMs,
            analyticsNamespace,
            initialStoreSize,
          );
        }
      } else {
        if (kvCacheKey) {
          writeRuntimeCacheEvent(
            "kv_write_skip",
            analyticsNamespace,
            start,
            initialStoreSize,
            ttlMs,
            "result_invalid",
          );
        }
        if (coloRead?.cache && coloRead.request) {
          writeRuntimeCacheEvent(
            "colo_write_skip",
            analyticsNamespace,
            start,
            initialStoreSize,
            ttlMs,
            "result_invalid",
          );
        }
      }
    }
    return result;
  })().catch((error) => {
    if (value) deleteCurrentEntry(store, storeKey, value);
    throw error;
  });
  store.set(storeKey, { expiresAt, value });
  pruneOldest(store);
  return value.then((result) => {
    recordPublicDataDeadline(resultExpiresAt);
    return result;
  });
}
