import { enqueueUserCalendarExportRebuild } from "@/features/calendar/server/calendar-export-queue";
import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import {
  deleteKvValue,
  readKvJson,
  readKvStream,
  writeKvJson,
} from "@/lib/cache/kv-cache";
import { sha256Base64Url } from "@/lib/crypto/web-crypto";
import { writeCalendarFeedCacheAnalytics } from "@/lib/metrics/analytics-engine";
import {
  getCloudflareCalendarExportsNamespace,
  runCloudflareTraceSpan,
} from "@/lib/ports/runtime";

// A feed built before the favorites import can omit classes and activities
// even if it is still fresh. Ignore those payloads on the first read.
const USER_CALENDAR_EXPORT_VALUE_VERSION = 3;
// Keep feeds "fresh" longer so calendar clients that poll often do not force a
// rebuild on every hit after 5 minutes. Writes still invalidate the cache.
export const USER_CALENDAR_EXPORT_FRESH_TTL_MS =
  CACHE_POLICIES.calendar.freshSeconds * 1000;
export const USER_CALENDAR_EXPORT_STALE_TTL_MS =
  CACHE_POLICIES.calendar.retainSeconds * 1000;
const USER_CALENDAR_EXPORT_KV_CACHE_TTL_SECONDS =
  CACHE_POLICIES.calendar.edgeSeconds;
const USER_CALENDAR_EXPORT_REVALIDATE_TTL_MS =
  USER_CALENDAR_EXPORT_KV_CACHE_TTL_SECONDS * 1_000;
const MAX_USER_CALENDAR_EXPORT_CACHE_ENTRIES = 100;
const FIRST_WRITE_RECHECK_MS = 2_000;

export type UserCalendarExportCacheStatus = "fresh" | "miss" | "stale";

type UserCalendarExport = {
  cacheControl: string;
  filename: string;
  text: string;
};

export type UserCalendarExportWithEtag = UserCalendarExport & {
  etag: string;
};

type StoredUserCalendarExport = UserCalendarExportWithEtag & {
  generatedAtMs: number;
  version: typeof USER_CALENDAR_EXPORT_VALUE_VERSION;
};

type UserCalendarExportCacheOptions = {
  defer?: (promise: Promise<unknown>) => void;
};

type MemoryUserCalendarExport = {
  calendar: StoredUserCalendarExport;
  revalidateAtMs: number;
  rebuildAfterMs: number;
};

const userCalendarExportCache = new Map<string, MemoryUserCalendarExport>();
// A write may precede the first local poll of an existing KV export.
const recentCalendarWrites = new Map<string, number>();
const userCalendarExportRefreshes = new Map<
  string,
  Promise<UserCalendarExportWithEtag | null>
>();

function cacheKey(userId: string) {
  // Old and new Workers must invalidate the same export during a rollout.
  return `user-calendar:v2:${userId}`;
}

function isStoredUserCalendarExport(
  value: unknown,
): value is StoredUserCalendarExport {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<StoredUserCalendarExport>;
  return (
    entry.version === USER_CALENDAR_EXPORT_VALUE_VERSION &&
    typeof entry.generatedAtMs === "number" &&
    Number.isFinite(entry.generatedAtMs) &&
    typeof entry.cacheControl === "string" &&
    typeof entry.etag === "string" &&
    typeof entry.filename === "string" &&
    typeof entry.text === "string"
  );
}

function pruneExpiredEntries(nowMs: number) {
  for (const [key, entry] of userCalendarExportCache) {
    if (
      nowMs - entry.calendar.generatedAtMs >
      USER_CALENDAR_EXPORT_STALE_TTL_MS
    ) {
      userCalendarExportCache.delete(key);
    }
  }
}

function pruneOldestEntries(entries: Map<string, unknown>) {
  while (entries.size > MAX_USER_CALENDAR_EXPORT_CACHE_ENTRIES) {
    const oldestKey = entries.keys().next().value;
    if (oldestKey === undefined) return;
    entries.delete(oldestKey);
  }
}

function recordCalendarFeedCacheStatus(
  status:
    | UserCalendarExportCacheStatus
    | "refresh_error"
    | "refresh_success"
    | "store_error",
) {
  writeCalendarFeedCacheAnalytics({
    feed: "user",
    status,
    storeSize: userCalendarExportCache.size,
    ttlMs: USER_CALENDAR_EXPORT_FRESH_TTL_MS,
  });
}

export async function createCalendarEtag(text: string) {
  return `"sha256-${await sha256Base64Url(text)}"`;
}

export function requestMatchesEtag(request: Request, etag: string) {
  const ifNoneMatch = request.headers.get("If-None-Match");
  if (!ifNoneMatch) return false;

  return ifNoneMatch.split(",").some((token) => {
    const normalized = token.trim().replace(/^W\//, "");
    return normalized === "*" || normalized === etag;
  });
}

// The queue consumer updates KV in a separate isolate. Keep serving the last
// good feed while it runs, but let this owner see the result on an earlier poll.
export function noteUserCalendarWrite(userId: string) {
  const now = Date.now();
  recentCalendarWrites.delete(userId);
  recentCalendarWrites.set(userId, now);
  pruneOldestEntries(recentCalendarWrites);
  const entry = userCalendarExportCache.get(userId);
  if (entry) {
    entry.revalidateAtMs = Math.min(
      entry.revalidateAtMs,
      now + FIRST_WRITE_RECHECK_MS,
    );
  }
}

function nextRevalidation(userId: string, generatedAtMs: number) {
  const now = Date.now();
  const written = recentCalendarWrites.get(userId);
  if (written !== undefined && generatedAtMs < written) {
    const deadline = written + USER_CALENDAR_EXPORT_REVALIDATE_TTL_MS;
    // A delayed queue, unchanged export or lagging replica must not turn
    // every conditional GET into a KV read. Back off within one normal TTL.
    if (now < deadline) {
      return Math.min(
        deadline,
        now + Math.max(FIRST_WRITE_RECHECK_MS, now - written),
      );
    }
  }
  recentCalendarWrites.delete(userId);
  return now + USER_CALENDAR_EXPORT_REVALIDATE_TTL_MS;
}

async function readStoredCalendar(userId: string) {
  const memoryEntry = userCalendarExportCache.get(userId);
  if (memoryEntry && Date.now() < memoryEntry.revalidateAtMs) {
    return memoryEntry.calendar;
  }

  const namespace = getCloudflareCalendarExportsNamespace();
  if (!namespace) return memoryEntry?.calendar ?? null;

  try {
    const key = cacheKey(userId);
    const entry = await runCloudflareTraceSpan(
      "calendar.export.kv.read",
      { "calendar.retained": Boolean(memoryEntry) },
      async (span) => {
        if (!memoryEntry || !namespace.getWithMetadata) {
          const value = await readKvJson(
            namespace,
            key,
            CACHE_POLICIES.calendar,
          );
          span?.setAttribute(
            "calendar.body.source",
            value === null ? "missing" : "kv_json",
          );
          return value;
        }
        const { value, metadata } = await readKvStream<
          Omit<StoredUserCalendarExport, "text">
        >(namespace, key, CACHE_POLICIES.calendar);
        if (!value) {
          span?.setAttribute("calendar.body.source", "missing");
          return null;
        }
        const reused =
          metadata?.etag === memoryEntry.calendar.etag
            ? { ...metadata, text: memoryEntry.calendar.text }
            : null;
        if (isStoredUserCalendarExport(reused)) {
          await value.cancel();
          span?.setAttribute("calendar.body.source", "memory");
          return reused;
        }
        const parsed: unknown = await new Response(value).json();
        span?.setAttribute("calendar.body.source", "kv_stream");
        return parsed;
      },
    );
    // Invalidation or a completed rebuild may replace this entry while KV is
    // pending. Its result must not restore deleted data or overwrite that write.
    const current = userCalendarExportCache.get(userId);
    if (current !== memoryEntry) return current?.calendar ?? null;
    if (!isStoredUserCalendarExport(entry)) {
      userCalendarExportCache.delete(userId);
      return null;
    }
    // A queue consumer updates its own isolate and KV, not the serving isolate.
    // Revalidate even fresh exports, and retain the local enqueue cooldown when
    // concurrent readers see the same (possibly not yet propagated) KV value.
    const calendar =
      current && current.calendar.generatedAtMs > entry.generatedAtMs
        ? current.calendar
        : entry;
    const revalidateAtMs = nextRevalidation(userId, calendar.generatedAtMs);
    if (current) {
      current.calendar = calendar;
      current.revalidateAtMs = revalidateAtMs;
    } else {
      userCalendarExportCache.set(userId, {
        calendar,
        revalidateAtMs,
        rebuildAfterMs: 0,
      });
      pruneOldestEntries(userCalendarExportCache);
    }
    return calendar;
  } catch {
    recordCalendarFeedCacheStatus("store_error");
    return userCalendarExportCache.get(userId)?.calendar ?? null;
  }
}

async function persistStoredCalendar(
  userId: string,
  entry: StoredUserCalendarExport,
) {
  const namespace = getCloudflareCalendarExportsNamespace();
  if (!namespace) return true;

  try {
    const { text: _text, ...metadata } = entry;
    await writeKvJson(
      namespace,
      cacheKey(userId),
      entry,
      CACHE_POLICIES.calendar,
      // KV metadata is limited to 1024 UTF-8 bytes.
      new TextEncoder().encode(JSON.stringify(metadata)).length <= 1024
        ? metadata
        : undefined,
    );
    return true;
  } catch {
    recordCalendarFeedCacheStatus("store_error");
    return false;
  }
}

// ical-generator stamps every VEVENT with the moment it was built, so two
// rebuilds of unchanged data differ in their DTSTAMP lines — and therefore in
// their etag — while describing the same calendar. Ignore those lines when
// deciding whether a rebuild produced anything new.
function sameCalendarContent(
  previous: UserCalendarExport,
  next: UserCalendarExport,
) {
  if (
    previous.cacheControl !== next.cacheControl ||
    previous.filename !== next.filename
  )
    return false;
  if (previous.text === next.text) return true;

  // Compare the ranges between stamps without constructing two normalized feeds.
  const previousStamps = /^DTSTAMP:.*$/gm;
  const nextStamps = /^DTSTAMP:.*$/gm;
  let previousStart = 0;
  let nextStart = 0;
  while (true) {
    const previousStamp = previousStamps.exec(previous.text);
    const nextStamp = nextStamps.exec(next.text);
    if (!previousStamp || !nextStamp) {
      return (
        !previousStamp &&
        !nextStamp &&
        previous.text.slice(previousStart) === next.text.slice(nextStart)
      );
    }
    if (
      previous.text.slice(previousStart, previousStamp.index) !==
      next.text.slice(nextStart, nextStamp.index)
    )
      return false;
    previousStart = previousStamps.lastIndex;
    nextStart = nextStamps.lastIndex;
  }
}

/**
 * Persist a built ICS export to isolate memory + KV (queue rebuild / sync miss).
 */
export async function storeBuiltUserCalendarExport(
  userId: string,
  calendar: UserCalendarExport,
  options: UserCalendarExportCacheOptions = {},
) {
  const previous = userCalendarExportCache.get(userId)?.calendar;
  // Rebuilds are enqueued far more often than a timetable changes, and every
  // put is a billed KV write of an entry the clients already hold. Keep the
  // stored export when this rebuild reproduces it, and keep its etag so
  // conditional requests still match. Rewrite it once it is no longer fresh:
  // that renews both the freshness window the read path uses and the KV
  // expiration, so skipping can never strand or expire a served entry.
  const unchanged = previous && sameCalendarContent(previous, calendar);
  if (
    unchanged &&
    Date.now() - previous.generatedAtMs <= USER_CALENDAR_EXPORT_FRESH_TTL_MS
  ) {
    recordCalendarFeedCacheStatus("refresh_success");
    return previous;
  }

  const stored: StoredUserCalendarExport = {
    ...calendar,
    text: unchanged ? previous.text : calendar.text,
    etag: unchanged ? previous.etag : await createCalendarEtag(calendar.text),
    generatedAtMs: Date.now(),
    version: USER_CALENDAR_EXPORT_VALUE_VERSION,
  };
  userCalendarExportCache.set(userId, {
    calendar: stored,
    revalidateAtMs: nextRevalidation(userId, stored.generatedAtMs),
    rebuildAfterMs: 0,
  });
  pruneOldestEntries(userCalendarExportCache);
  const persistence = persistStoredCalendar(userId, stored);
  if (options.defer) {
    const deferredPersistence = persistence.then((persisted) => {
      if (!persisted) {
        throw new Error("Calendar export cache persistence failed");
      }
      recordCalendarFeedCacheStatus("refresh_success");
    });
    options.defer(deferredPersistence);
  } else {
    if (!(await persistence)) {
      throw new Error("Calendar export cache persistence failed");
    }
    recordCalendarFeedCacheStatus("refresh_success");
  }
  return stored;
}

function refreshUserCalendarExport(
  userId: string,
  buildExport: () => Promise<UserCalendarExport | null>,
  defer?: (promise: Promise<unknown>) => void,
) {
  const pending = userCalendarExportRefreshes.get(userId);
  if (pending) return pending;

  const refresh = (async () => {
    let calendar: UserCalendarExport | null;
    try {
      calendar = await buildExport();
    } catch (error) {
      recordCalendarFeedCacheStatus("refresh_error");
      throw error;
    }
    if (!calendar) return null;
    return storeBuiltUserCalendarExport(userId, calendar, { defer });
  })();

  userCalendarExportRefreshes.set(userId, refresh);
  void refresh.then(
    () => userCalendarExportRefreshes.delete(userId),
    () => userCalendarExportRefreshes.delete(userId),
  );
  return refresh;
}

function scheduleStaleCalendarExportRebuild(
  userId: string,
  defer?: (promise: Promise<unknown>) => void,
) {
  const memoryEntry = userCalendarExportCache.get(userId);
  const nowMs = Date.now();
  if (memoryEntry && nowMs < memoryEntry.rebuildAfterMs) return;
  const rebuildAfterMs = nowMs + USER_CALENDAR_EXPORT_REVALIDATE_TTL_MS;
  if (memoryEntry) memoryEntry.rebuildAfterMs = rebuildAfterMs;
  const enqueue = enqueueUserCalendarExportRebuild(userId).catch((error) => {
    // A failed send must not suppress the next poll's retry. Do not clear a
    // newer request's cooldown if an earlier slow enqueue fails later.
    if (memoryEntry?.rebuildAfterMs === rebuildAfterMs) {
      memoryEntry.rebuildAfterMs = 0;
    }
    throw error;
  });
  if (defer) {
    try {
      defer(enqueue);
      return;
    } catch {
      // A failed scheduler must not turn a stale response into an error.
    }
  }

  enqueue.catch(() => {
    // The enqueue helper records a low-cardinality failure metric. Keep this
    // no-defer path non-blocking without leaving an unhandled rejection.
  });
}

export async function getCachedUserCalendarExport(
  userId: string,
  buildExport: () => Promise<UserCalendarExport | null>,
  options: UserCalendarExportCacheOptions = {},
) {
  const nowMs = Date.now();
  pruneExpiredEntries(nowMs);

  const cached = await readStoredCalendar(userId);
  if (cached) {
    const ageMs = Math.max(0, nowMs - cached.generatedAtMs);
    if (ageMs <= USER_CALENDAR_EXPORT_FRESH_TTL_MS) {
      recordCalendarFeedCacheStatus("fresh");
      return {
        calendar: cached,
        status: "fresh" satisfies UserCalendarExportCacheStatus,
      };
    }

    if (ageMs <= USER_CALENDAR_EXPORT_STALE_TTL_MS) {
      // Serve stale immediately and enqueue a Queue rebuild. Do not rebuild ICS
      // on the request path (or inside waitUntil) — that path hit cpu_ms / cancel.
      scheduleStaleCalendarExportRebuild(userId, options.defer);
      recordCalendarFeedCacheStatus("stale");
      return {
        calendar: cached,
        status: "stale" satisfies UserCalendarExportCacheStatus,
      };
    }

    userCalendarExportCache.delete(userId);
  }

  recordCalendarFeedCacheStatus("miss");
  const calendar = await refreshUserCalendarExport(
    userId,
    buildExport,
    options.defer,
  );
  return {
    calendar,
    status: "miss" satisfies UserCalendarExportCacheStatus,
  };
}

export async function invalidateUserCalendarExportCache(userId: string) {
  recentCalendarWrites.delete(userId);
  userCalendarExportCache.delete(userId);
  userCalendarExportRefreshes.delete(userId);

  const namespace = getCloudflareCalendarExportsNamespace();
  if (!namespace) return;

  try {
    await deleteKvValue(namespace, cacheKey(userId));
  } catch {
    recordCalendarFeedCacheStatus("store_error");
  }
}
