import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getCachedUserCalendarExport,
  invalidateUserCalendarExportCache,
  requestMatchesEtag,
  resetUserCalendarExportCacheForTest,
  storeBuiltUserCalendarExport,
  USER_CALENDAR_EXPORT_FRESH_TTL_MS,
} from "@/features/calendar/server/calendar-export-cache";
import {
  scheduleUserCalendarExportRebuild,
  setCalendarExportRebuildSenderForTest,
} from "@/features/calendar/server/calendar-export-queue";
import {
  type CloudflareTraceSpan,
  runWithCloudflareRuntimeEnv,
  setCloudflareRuntimeEnv,
} from "@/lib/adapters/cloudflare-runtime";
import { createDeferred } from "../../../shared/deferred";

const calendarExport = {
  cacheControl: "private, no-store",
  filename: "life-ustc-subscriptions.ics",
  text: "BEGIN:VCALENDAR\nEND:VCALENDAR",
};

function kvNamespace() {
  const values = new Map<string, string>();
  return {
    delete: vi.fn(async (key: string) => {
      values.delete(key);
    }),
    get: vi.fn(async (key: string) => {
      const value = values.get(key);
      return value ? JSON.parse(value) : null;
    }),
    put: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
  };
}

describe("用户 iCal 导出缓存", () => {
  afterEach(() => {
    resetUserCalendarExportCacheForTest();
    setCalendarExportRebuildSenderForTest(undefined);
    setCloudflareRuntimeEnv(undefined);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("revalidates equal calendar text without consuming the KV body", async () => {
    vi.useFakeTimers();
    const namespace = kvNamespace();
    const cancel = vi.fn();
    const getWithMetadata = vi.fn();
    setCloudflareRuntimeEnv({
      CALENDAR_EXPORTS: { ...namespace, getWithMetadata },
    });
    const stored = await storeBuiltUserCalendarExport("user-1", calendarExport);
    const { text: _text, ...metadata } = stored;
    vi.advanceTimersByTime(61_000);
    getWithMetadata.mockResolvedValue({
      metadata,
      value: new ReadableStream({ cancel }),
    });
    const build = vi.fn();
    const hit = await getCachedUserCalendarExport("user-1", build);
    expect(hit.calendar).toEqual(stored);
    expect(cancel).toHaveBeenCalledOnce();
    expect(namespace.get).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalled();
    vi.advanceTimersByTime(61_000);
    const updated = {
      ...stored,
      text: "changed",
      etag: '"changed"',
      generatedAtMs: Date.now(),
    };
    getWithMetadata.mockResolvedValue({
      metadata: null,
      value: new Response(JSON.stringify(updated)).body,
    });
    expect(
      (await getCachedUserCalendarExport("user-1", build)).calendar,
    ).toEqual(updated);
    expect(namespace.get).not.toHaveBeenCalled();
  });

  it("reports the KV body source only for completed reads", async () => {
    vi.useFakeTimers();
    const namespace = kvNamespace();
    const getWithMetadata = vi.fn();
    const setAttribute = vi.fn();
    const enterSpan = <T>(
      name: string,
      callback: (span: CloudflareTraceSpan) => T,
    ) => {
      expect(name).toBe("calendar.export.kv.read");
      return callback({ isTraced: true, setAttribute });
    };
    await runWithCloudflareRuntimeEnv(
      { CALENDAR_EXPORTS: { ...namespace, getWithMetadata } },
      async () => {
        const build = vi.fn().mockResolvedValue(calendarExport);
        const read = () => getCachedUserCalendarExport("user-1", build);
        const { calendar: stored } = await read();
        if (!stored)
          throw new Error("Expected initial calendar build to succeed");
        resetUserCalendarExportCacheForTest();
        await read();
        await read(); // Still fresh in memory; no KV span.
        const { text: _text, ...metadata } = stored;
        vi.advanceTimersByTime(61_000);
        getWithMetadata.mockResolvedValueOnce({
          metadata,
          value: new Response("unused").body,
        });
        await read();
        vi.advanceTimersByTime(61_000);
        getWithMetadata.mockResolvedValueOnce({
          metadata: null,
          value: new Response(JSON.stringify(stored)).body,
        });
        await read();
        vi.advanceTimersByTime(61_000);
        getWithMetadata.mockRejectedValueOnce(new Error("KV unavailable"));
        expect((await read()).calendar).toEqual(stored);
        getWithMetadata.mockResolvedValueOnce({ metadata: null, value: null });
        await read();
        expect(
          setAttribute.mock.calls
            .filter(([key]) => key === "calendar.body.source")
            .map(([, source]) => source),
        ).toEqual(["missing", "kv_json", "memory", "kv_stream", "missing"]);
      },
      { tracing: { enterSpan } },
    );
  });

  it("ical.feed-telemetry-private", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const namespace = kvNamespace();
    const writeDataPoint = vi.fn();
    setCloudflareRuntimeEnv({
      ANALYTICS: { writeDataPoint },
      CALENDAR_EXPORTS: namespace,
    });
    const buildExport = vi.fn().mockResolvedValue({
      ...calendarExport,
      text: "BEGIN:VCALENDAR\nDESCRIPTION:https://example.test/api/calendar-feeds/feed-credential-secret.ics\nEND:VCALENDAR",
    });

    const first = await getCachedUserCalendarExport("user-1", buildExport);
    resetUserCalendarExportCacheForTest();
    const second = await getCachedUserCalendarExport("user-1", buildExport);

    expect(first.status).toBe("miss");
    expect(second.status).toBe("fresh");
    expect(buildExport).toHaveBeenCalledTimes(1);
    expect(namespace.put).toHaveBeenCalledWith(
      "life-ustc:cache:v1:calendar:user-1:ics-v2",
      expect.any(String),
      expect.objectContaining({
        expirationTtl: 86_400,
        metadata: expect.objectContaining({ etag: expect.any(String) }),
      }),
    );
    expect(namespace.get).toHaveBeenLastCalledWith(
      "life-ustc:cache:v1:calendar:user-1:ics-v2",
      {
        cacheTtl: 60,
        type: "json",
      },
    );
    expect(second.calendar?.etag).toMatch(/^"sha256-[A-Za-z0-9_-]+"$/);

    expect(writeDataPoint).toHaveBeenCalledWith({
      indexes: ["cache:calendar:user"],
      blobs: ["calendar_feed_cache", "user", "miss"],
      doubles: [USER_CALENDAR_EXPORT_FRESH_TTL_MS, 0],
    });
    expect(writeDataPoint).toHaveBeenCalledWith({
      indexes: ["cache:calendar:user"],
      blobs: ["calendar_feed_cache", "user", "fresh"],
      doubles: [USER_CALENDAR_EXPORT_FRESH_TTL_MS, 1],
    });
    for (const secret of [
      "user-1",
      "feed-credential-secret",
      "https://example.test/api/calendar-feeds/",
    ]) {
      expect(JSON.stringify(writeDataPoint.mock.calls)).not.toContain(secret);
    }
  });

  it("calendar.feed-cache-refresh", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const namespace = kvNamespace();
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    const enqueued: unknown[] = [];
    let finishEnqueue: (() => void) | undefined;
    setCalendarExportRebuildSenderForTest((message) => {
      enqueued.push(message);
      return new Promise<void>((resolve) => {
        finishEnqueue = resolve;
      });
    });
    const buildExport = vi.fn().mockResolvedValue(calendarExport);

    await getCachedUserCalendarExport("user-1", buildExport);
    vi.advanceTimersByTime(USER_CALENDAR_EXPORT_FRESH_TTL_MS + 1);
    const tasks: Promise<unknown>[] = [];
    const stale = await getCachedUserCalendarExport("user-1", buildExport, {
      defer: (promise) => tasks.push(promise),
    });

    expect(stale.status).toBe("stale");
    expect(stale.calendar?.text).toBe(calendarExport.text);
    expect(tasks).toHaveLength(1);
    expect(buildExport).toHaveBeenCalledTimes(1);
    expect(enqueued).toHaveLength(1);
    expect(enqueued[0]).toEqual({ type: "user", userId: "user-1" });
    finishEnqueue?.();
    await expect(tasks[0]).resolves.toBeUndefined();

    // Repeated polling retains the stale response without another rebuild.
    const stillStale = await getCachedUserCalendarExport("user-1", buildExport);
    expect(stillStale.status).toBe("stale");
    expect(stillStale.calendar?.text).toBe(calendarExport.text);
    expect(buildExport).toHaveBeenCalledTimes(1);
    expect(enqueued).toHaveLength(1);
  });

  it("calendar.feed-refresh-visible", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const namespace = kvNamespace();
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    const sender = vi.fn().mockResolvedValue(undefined);
    setCalendarExportRebuildSenderForTest(sender);
    const buildExport = vi.fn().mockResolvedValue(calendarExport);

    await getCachedUserCalendarExport("user-1", buildExport);
    vi.advanceTimersByTime(USER_CALENDAR_EXPORT_FRESH_TTL_MS + 1);
    expect(
      (await getCachedUserCalendarExport("user-1", buildExport)).status,
    ).toBe("stale");

    // Load a separate module graph: the queue consumer has its own memory map,
    // but both isolates share the same persistent KV namespace.
    vi.resetModules();
    const consumerCache = await import(
      "@/features/calendar/server/calendar-export-cache"
    );
    const consumerRuntime = await import("@/lib/adapters/cloudflare-runtime");
    consumerRuntime.setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    try {
      vi.advanceTimersByTime(10_000);
      const updated = {
        ...calendarExport,
        text: `${calendarExport.text}\nnew`,
      };
      await consumerCache.storeBuiltUserCalendarExport("user-1", updated);

      const beforeRevalidation = await getCachedUserCalendarExport(
        "user-1",
        buildExport,
      );
      expect(beforeRevalidation.calendar?.text).toBe(calendarExport.text);
      expect(sender).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(50_000);
      const refreshed = await getCachedUserCalendarExport(
        "user-1",
        buildExport,
      );
      expect(refreshed.status).toBe("fresh");
      expect(refreshed.calendar?.text).toBe(updated.text);
      expect(sender).toHaveBeenCalledTimes(1);
      expect(buildExport).toHaveBeenCalledTimes(1);
    } finally {
      consumerCache.resetUserCalendarExportCacheForTest();
      consumerRuntime.setCloudflareRuntimeEnv(undefined);
    }
  });

  it("calendar.feed-unchanged-rebuild-write", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const namespace = kvNamespace();
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    // ical-generator stamps each VEVENT with its build time, so an unchanged
    // timetable still produces different bytes on every rebuild.
    const buildAt = (stamp: string, summary = "待办截止：报告") => ({
      ...calendarExport,
      text: [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "UID:https://example.test/todo/todo-1",
        `DTSTAMP:${stamp}`,
        `SUMMARY:${summary}`,
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    });

    const first = await storeBuiltUserCalendarExport(
      "user-1",
      buildAt("20260607T000000Z"),
    );
    expect(namespace.put).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_000);
    const unchanged = await storeBuiltUserCalendarExport(
      "user-1",
      buildAt("20260607T000100Z"),
    );

    expect(namespace.put).toHaveBeenCalledTimes(1);
    expect(unchanged.etag).toBe(first.etag);
    expect(unchanged.text).toBe(first.text);
    expect(unchanged.generatedAtMs).toBe(first.generatedAtMs);

    const changed = await storeBuiltUserCalendarExport(
      "user-1",
      buildAt("20260607T000100Z", "待办截止：改期后的报告"),
    );

    expect(namespace.put).toHaveBeenCalledTimes(2);
    expect(changed.etag).not.toBe(first.etag);

    // Past the freshness window the unchanged export is written again, which
    // renews the shared-cache expiration instead of letting it age out.
    vi.advanceTimersByTime(USER_CALENDAR_EXPORT_FRESH_TTL_MS + 1);
    const renewed = await storeBuiltUserCalendarExport(
      "user-1",
      buildAt("20260607T003200Z", "待办截止：改期后的报告"),
    );

    expect(namespace.put).toHaveBeenCalledTimes(3);
    expect(namespace.put).toHaveBeenLastCalledWith(
      "life-ustc:cache:v1:calendar:user-1:ics-v2",
      expect.any(String),
      expect.objectContaining({
        expirationTtl: 86_400,
        metadata: expect.objectContaining({ etag: expect.any(String) }),
      }),
    );
    expect(renewed.generatedAtMs).toBe(Date.now());
    expect(renewed.text).toBe(changed.text);
    expect(renewed.etag).toBe(changed.etag);
  });

  it("calendar.feed-refresh-coalescing", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const namespace = kvNamespace();
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    const sender = vi.fn().mockResolvedValue(undefined);
    setCalendarExportRebuildSenderForTest(sender);
    const buildExport = vi.fn().mockResolvedValue(calendarExport);
    await getCachedUserCalendarExport("user-1", buildExport);
    vi.advanceTimersByTime(USER_CALENDAR_EXPORT_FRESH_TTL_MS + 1);

    for (let minute = 0; minute < 3; minute += 1) {
      const polls = await Promise.all(
        Array.from({ length: 10 }, () =>
          getCachedUserCalendarExport("user-1", buildExport),
        ),
      );
      expect(polls.every((poll) => poll.status === "stale")).toBe(true);
      expect(sender).toHaveBeenCalledTimes(minute + 1);
      vi.advanceTimersByTime(60_000);
    }
    expect(buildExport).toHaveBeenCalledTimes(1);
  });

  it("calendar.feed-write-rebuild-independent", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const sender = vi.fn().mockResolvedValue(undefined);
    setCalendarExportRebuildSenderForTest(sender);
    const buildExport = vi.fn().mockResolvedValue(calendarExport);
    await getCachedUserCalendarExport("user-1", buildExport);
    vi.advanceTimersByTime(USER_CALENDAR_EXPORT_FRESH_TTL_MS + 1);
    await getCachedUserCalendarExport("user-1", buildExport);

    const tasks: Promise<unknown>[] = [];
    scheduleUserCalendarExportRebuild("user-1", (task) => tasks.push(task));
    await Promise.all(tasks);
    expect(sender).toHaveBeenCalledTimes(2);
  });

  it("failed KV revalidation keeps the export without postponing the next read", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const namespace = kvNamespace();
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    const buildExport = vi.fn().mockResolvedValue(calendarExport);
    const first = await getCachedUserCalendarExport("user-1", buildExport);
    vi.advanceTimersByTime(60_000);
    namespace.get.mockRejectedValueOnce(new Error("KV unavailable"));
    const cached = await getCachedUserCalendarExport("user-1", buildExport);
    expect(cached.calendar?.text).toBe(calendarExport.text);
    expect(buildExport).toHaveBeenCalledTimes(1);

    const updated = {
      ...first.calendar,
      text: "updated by another isolate",
      generatedAtMs: Date.now(),
      version: 2,
    };
    namespace.get.mockResolvedValueOnce(updated);
    const refreshed = await getCachedUserCalendarExport("user-1", buildExport);
    expect(refreshed.calendar?.text).toBe(updated.text);
    expect(namespace.get).toHaveBeenCalledTimes(3);
  });

  it("invalidation removes the local stale enqueue cooldown", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const namespace = kvNamespace();
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    const sender = vi.fn().mockResolvedValue(undefined);
    setCalendarExportRebuildSenderForTest(sender);
    const buildExport = vi.fn().mockResolvedValue(calendarExport);
    await getCachedUserCalendarExport("user-1", buildExport);
    vi.advanceTimersByTime(USER_CALENDAR_EXPORT_FRESH_TTL_MS + 1);
    await getCachedUserCalendarExport("user-1", buildExport);
    const oldKvValue = await namespace.get(
      "life-ustc:cache:v1:calendar:user-1:ics-v2",
    );

    await invalidateUserCalendarExportCache("user-1");
    // An edge may still see the old value during KV delete propagation.
    namespace.get.mockResolvedValueOnce(oldKvValue);
    await getCachedUserCalendarExport("user-1", buildExport);
    expect(sender).toHaveBeenCalledTimes(2);
  });

  it.each(["old", "error"])(
    "does not restore invalidated memory when a pending KV read returns %s",
    async (result) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
      const namespace = kvNamespace();
      setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
      const previous = await storeBuiltUserCalendarExport(
        "user-1",
        calendarExport,
      );
      vi.advanceTimersByTime(60_000);
      const pendingRead = createDeferred<typeof previous | null>();
      namespace.get.mockReturnValueOnce(pendingRead.promise);
      const updated = { ...calendarExport, text: "after invalidation" };
      const buildExport = vi.fn().mockResolvedValue(updated);
      const request = getCachedUserCalendarExport("user-1", buildExport);

      await invalidateUserCalendarExportCache("user-1");
      if (result === "error") pendingRead.reject(new Error("KV unavailable"));
      else pendingRead.resolve(previous);

      const refreshed = await request;
      expect(refreshed.status).toBe("miss");
      expect(refreshed.calendar?.text).toBe(updated.text);
      expect(buildExport).toHaveBeenCalledOnce();
      expect(
        (await getCachedUserCalendarExport("user-1", buildExport)).calendar
          ?.text,
      ).toBe(updated.text);
      expect(buildExport).toHaveBeenCalledOnce();
    },
  );

  it.each(["old", "null", "error"])(
    "retains a completed local rebuild when a pending KV read returns %s",
    async (result) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
      const namespace = kvNamespace();
      setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
      const previous = await storeBuiltUserCalendarExport(
        "user-1",
        calendarExport,
      );
      vi.advanceTimersByTime(60_000);
      const pendingRead = createDeferred<typeof previous | null>();
      namespace.get.mockReturnValueOnce(pendingRead.promise);
      const buildExport = vi.fn().mockResolvedValue(calendarExport);
      const request = getCachedUserCalendarExport("user-1", buildExport);
      const updated = { ...calendarExport, text: "completed queue rebuild" };

      await storeBuiltUserCalendarExport("user-1", updated);
      if (result === "error") pendingRead.reject(new Error("KV unavailable"));
      else pendingRead.resolve(result === "null" ? null : previous);

      const refreshed = await request;
      expect(refreshed.status).toBe("fresh");
      expect(refreshed.calendar?.text).toBe(updated.text);
      expect(
        (await getCachedUserCalendarExport("user-1", buildExport)).calendar
          ?.text,
      ).toBe(updated.text);
      expect(buildExport).not.toHaveBeenCalled();
    },
  );

  it("uses a concurrent KV read's populated cache instead of rebuilding", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const namespace = kvNamespace();
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    const stored = await storeBuiltUserCalendarExport("user-1", calendarExport);
    resetUserCalendarExportCacheForTest();
    const pendingRead = createDeferred<typeof stored | null>();
    namespace.get.mockReturnValueOnce(pendingRead.promise);
    const buildExport = vi.fn().mockResolvedValue(calendarExport);
    const first = getCachedUserCalendarExport("user-1", buildExport);

    const second = await getCachedUserCalendarExport("user-1", buildExport);
    pendingRead.resolve(null);
    expect((await first).calendar?.text).toBe(calendarExport.text);
    expect(second.calendar?.text).toBe(calendarExport.text);
    expect(buildExport).not.toHaveBeenCalled();
  });

  it("cold miss 将 KV 写入移出响应关键路径", async () => {
    let finishPut: (() => void) | undefined;
    const namespace = {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishPut = resolve;
          }),
      ),
    };
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    const tasks: Promise<unknown>[] = [];

    const result = await getCachedUserCalendarExport(
      "user-1",
      vi.fn().mockResolvedValue(calendarExport),
      { defer: (promise) => tasks.push(promise) },
    );

    expect(result.status).toBe("miss");
    expect(namespace.put).toHaveBeenCalledOnce();
    expect(tasks).toHaveLength(1);

    finishPut?.();
    await expect(tasks[0]).resolves.toBeUndefined();
  });

  it("refresh 失败时记录 refresh_error 且保留失败结果", async () => {
    const writeDataPoint = vi.fn();
    setCloudflareRuntimeEnv({ ANALYTICS: { writeDataPoint } });
    const refreshFailure = new Error("private refresh detail");

    await expect(
      getCachedUserCalendarExport(
        "user-1",
        vi.fn().mockRejectedValue(refreshFailure),
      ),
    ).rejects.toBe(refreshFailure);

    expect(writeDataPoint).toHaveBeenCalledWith({
      indexes: ["cache:calendar:user"],
      blobs: ["calendar_feed_cache", "user", "refresh_error"],
      doubles: [USER_CALENDAR_EXPORT_FRESH_TTL_MS, 0],
    });
    expect(JSON.stringify(writeDataPoint.mock.calls)).not.toContain(
      "private refresh detail",
    );
  });

  it("合并同一 isolate 内的并发 miss", async () => {
    const namespace = kvNamespace();
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });
    let resolveBuild: ((value: typeof calendarExport) => void) | undefined;
    const buildExport = vi.fn(
      () =>
        new Promise<typeof calendarExport>((resolve) => {
          resolveBuild = resolve;
        }),
    );

    const first = getCachedUserCalendarExport("user-1", buildExport);
    const second = getCachedUserCalendarExport("user-1", buildExport);
    await vi.waitFor(() => expect(buildExport).toHaveBeenCalledTimes(1));
    resolveBuild?.(calendarExport);

    const results = await Promise.all([first, second]);
    expect(results.map((result) => result.status)).toEqual(["miss", "miss"]);
    expect(namespace.put).toHaveBeenCalledTimes(1);
  });

  it("无 defer 时仍立即返回 stale 且不在请求路径重建", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const enqueued: unknown[] = [];
    setCalendarExportRebuildSenderForTest(async (message) => {
      enqueued.push(message);
    });
    const buildExport = vi.fn().mockResolvedValue(calendarExport);

    await getCachedUserCalendarExport("user-1", buildExport);
    vi.advanceTimersByTime(USER_CALENDAR_EXPORT_FRESH_TTL_MS + 1);
    const stale = await getCachedUserCalendarExport("user-1", buildExport);

    expect(stale.status).toBe("stale");
    expect(stale.calendar?.text).toBe(calendarExport.text);
    // Request path must not call buildExport again; rebuild is queued.
    expect(buildExport).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(enqueued).toHaveLength(1));
    expect(enqueued[0]).toEqual({ type: "user", userId: "user-1" });
  });

  it("calendar.feed-enqueue-retry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-07T00:00:00.000Z"));
    const namespace = kvNamespace();
    const writeDataPoint = vi.fn();
    setCloudflareRuntimeEnv({
      ANALYTICS: { writeDataPoint },
      CALENDAR_EXPORTS: namespace,
    });
    setCalendarExportRebuildSenderForTest(() =>
      Promise.reject(new Error("private user id")),
    );
    const buildExport = vi.fn().mockResolvedValue(calendarExport);

    await getCachedUserCalendarExport("user-1", buildExport);
    vi.advanceTimersByTime(USER_CALENDAR_EXPORT_FRESH_TTL_MS + 1);
    const tasks: Promise<unknown>[] = [];
    const stale = await getCachedUserCalendarExport("user-1", buildExport, {
      defer: (promise) => tasks.push(promise),
    });

    expect(stale.status).toBe("stale");
    expect(stale.calendar?.text).toBe(calendarExport.text);
    expect(tasks).toHaveLength(1);
    await expect(tasks[0]).rejects.toThrow("private user id");
    expect(writeDataPoint).toHaveBeenCalledWith({
      indexes: ["calendar_export_rebuild_enqueue_error"],
      blobs: ["calendar_export_rebuild", "enqueue_error"],
      doubles: [1],
    });
    expect(JSON.stringify(writeDataPoint.mock.calls)).not.toContain(
      "private user id",
    );

    const retrySender = vi.fn().mockResolvedValue(undefined);
    setCalendarExportRebuildSenderForTest(retrySender);
    await getCachedUserCalendarExport("user-1", buildExport, {
      defer: (promise) => tasks.push(promise),
    });
    await expect(tasks[1]).resolves.toBeUndefined();
    expect(retrySender).toHaveBeenCalledOnce();
  });

  it("KV store 失败时不记录 refresh_success", async () => {
    const writeDataPoint = vi.fn();
    const namespace = {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn().mockRejectedValue(new Error("private storage detail")),
    };
    setCloudflareRuntimeEnv({
      ANALYTICS: { writeDataPoint },
      CALENDAR_EXPORTS: namespace,
    });

    await expect(
      getCachedUserCalendarExport(
        "user-1",
        vi.fn().mockResolvedValue(calendarExport),
      ),
    ).rejects.toThrow("Calendar export cache persistence failed");

    expect(writeDataPoint).toHaveBeenCalledWith({
      indexes: ["cache:calendar:user"],
      blobs: ["calendar_feed_cache", "user", "store_error"],
      doubles: [USER_CALENDAR_EXPORT_FRESH_TTL_MS, 1],
    });
    expect(writeDataPoint).not.toHaveBeenCalledWith({
      indexes: ["cache:calendar:user"],
      blobs: ["calendar_feed_cache", "user", "refresh_success"],
      doubles: [USER_CALENDAR_EXPORT_FRESH_TTL_MS, 1],
    });
    expect(JSON.stringify(writeDataPoint.mock.calls)).not.toContain(
      "private storage detail",
    );
  });

  it("KV 不可用时仍使用 isolate 内存缓存", async () => {
    const buildExport = vi.fn().mockResolvedValue(calendarExport);

    const first = await getCachedUserCalendarExport("user-1", buildExport);
    const second = await getCachedUserCalendarExport("user-1", buildExport);

    expect(first.status).toBe("miss");
    expect(second.status).toBe("fresh");
    expect(buildExport).toHaveBeenCalledTimes(1);
  });

  it("不缓存空日历结果", async () => {
    const buildExport = vi.fn().mockResolvedValue(null);

    await getCachedUserCalendarExport("user-1", buildExport);
    await getCachedUserCalendarExport("user-1", buildExport);

    expect(buildExport).toHaveBeenCalledTimes(2);
  });

  it("匹配强 ETag、弱 ETag 和多值 If-None-Match", () => {
    const etag = '"sha256-calendar"';

    expect(
      requestMatchesEtag(
        new Request("https://example.test", {
          headers: { "If-None-Match": '"other", W/"sha256-calendar"' },
        }),
        etag,
      ),
    ).toBe(true);
    expect(
      requestMatchesEtag(
        new Request("https://example.test", {
          headers: { "If-None-Match": '"other"' },
        }),
        etag,
      ),
    ).toBe(false);
  });

  it("deletes cached exports from memory and KV", async () => {
    const namespace = kvNamespace();
    setCloudflareRuntimeEnv({ CALENDAR_EXPORTS: namespace });

    const buildExport = vi.fn(async () => calendarExport);
    await getCachedUserCalendarExport("user-1", buildExport);
    expect(buildExport).toHaveBeenCalledOnce();

    await invalidateUserCalendarExportCache("user-1");
    await getCachedUserCalendarExport("user-1", buildExport);

    expect(buildExport).toHaveBeenCalledTimes(2);
    expect(namespace.delete).toHaveBeenCalledWith(
      "life-ustc:cache:v1:calendar:user-1:ics-v2",
    );
  });
});
