import { afterEach, describe, expect, it, vi } from "vitest";
import { getCatalogDetailCacheRevision } from "@/features/catalog/server/catalog-detail-cache-revision";
import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import {
  cacheGenerationKey,
  invalidateCatalogDataCaches,
} from "@/lib/cache/cache-generation";
import { cacheKey, canonicalCacheInput } from "@/lib/cache/cache-key";
import { resetPublicRuntimeCacheForTest } from "@/lib/public-runtime-cache";

const { databaseRead } = vi.hoisted(() => ({
  databaseRead: vi.fn(() => {
    throw new Error("No database preflight allowed");
  }),
}));
vi.mock("@/lib/db/prisma-adapter", () => ({
  withRuntimeDatabaseAdapter: databaseRead,
}));

function storage() {
  const values = new Map<string, unknown>();
  return {
    values,
    get: vi.fn(async (key: string) => values.get(key) ?? null),
    put: vi.fn(async (key: string, text: string) => {
      values.set(key, JSON.parse(text));
    }),
    delete: vi.fn(async (key: string) => {
      values.delete(key);
    }),
  };
}

afterEach(() => {
  resetPublicRuntimeCacheForTest();
  vi.clearAllMocks();
});

describe("catalog KV invalidation", () => {
  it("reads a generation once per request without a database preflight", async () => {
    const namespace = storage();
    const env = { CATALOG_DETAIL_CORE: namespace };
    await runWithCloudflareRuntimeEnv(env, async () => {
      expect(
        await Promise.all([
          getCatalogDetailCacheRevision(),
          getCatalogDetailCacheRevision(),
        ]),
      ).toEqual(["initial", "initial"]);
      expect(namespace.get).toHaveBeenCalledOnce();
      expect(namespace.get).toHaveBeenCalledWith(cacheGenerationKey("global"), {
        type: "json",
        cacheTtl: 30,
      });
    });
    expect(databaseRead).not.toHaveBeenCalled();
  });

  it("reuses a resolved generation briefly across requests, then revalidates KV", async () => {
    const namespace = storage();
    namespace.values.set(cacheGenerationKey(), { schema: 1, token: "old" });
    const read = () =>
      runWithCloudflareRuntimeEnv({ CATALOG_DETAIL_CORE: namespace }, () =>
        getCatalogDetailCacheRevision(),
      );
    const clock = vi.spyOn(Date, "now").mockReturnValue(100_000);
    try {
      expect(await read()).toBe("old");
      namespace.values.set(cacheGenerationKey(), { schema: 1, token: "new" });
      clock.mockReturnValue(129_999);
      expect(await read()).toBe("old");
      expect(namespace.get).toHaveBeenCalledOnce();
      clock.mockReturnValue(130_000);
      expect(await read()).toBe("new");
      expect(namespace.get).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it("a slow control read cannot undo a completed local invalidation", async () => {
    const namespace = storage();
    let release!: (value: { schema: 1; token: string }) => void;
    namespace.get.mockImplementationOnce(
      () =>
        new Promise<{ schema: 1; token: string }>((resolve) => {
          release = resolve;
        }),
    );
    const env = { CATALOG_DETAIL_CORE: namespace };
    const read = () =>
      runWithCloudflareRuntimeEnv(env, () => getCatalogDetailCacheRevision());
    const old = read();
    await runWithCloudflareRuntimeEnv(env, invalidateCatalogDataCaches);
    const published = await read();
    release({ schema: 1, token: "old" });
    expect(await old).toBe("old");
    expect(await read()).toBe(published);
    expect(namespace.get).toHaveBeenCalledOnce();
  });

  it("rendering-and-cache.cache-layers-and-invalidation-7", async () => {
    const namespace = storage();
    const env = { CATALOG_DETAIL_CORE: namespace };
    const read = () =>
      runWithCloudflareRuntimeEnv(env, () => getCatalogDetailCacheRevision());
    expect(await read()).toBe("initial");
    await runWithCloudflareRuntimeEnv(env, invalidateCatalogDataCaches);
    const next = await read();
    expect(next).toBeTypeOf("string");
    expect(next).not.toBe("initial");
    await runWithCloudflareRuntimeEnv(env, invalidateCatalogDataCaches);
    expect(await read()).not.toBe(next);
    expect(databaseRead).not.toHaveBeenCalled();
    expect(namespace.put).toHaveBeenCalledTimes(2);
  });

  it("a cache hit performs no database or loader calls; import invalidation reloads facts", async () => {
    const namespace = storage();
    const env = { CATALOG_DETAIL_CORE: namespace };
    const load = vi.fn(async () => ({ id: 7 }));
    const read = () =>
      runWithCloudflareRuntimeEnv(env, () =>
        cachedCatalogRuntimeData(
          "catalog:courses-list:zh-cn",
          "same-query",
          "https://life.example",
          load,
        ),
      );
    expect(await read()).toEqual({ id: 7 });
    expect(await read()).toEqual({ id: 7 });
    expect(load).toHaveBeenCalledOnce();
    await runWithCloudflareRuntimeEnv(env, invalidateCatalogDataCaches);
    await read();
    expect(load).toHaveBeenCalledTimes(2);
    expect(databaseRead).not.toHaveBeenCalled();
  });

  it("a KV hit after isolate eviction avoids both the loader and database preflight", async () => {
    const namespace = storage();
    const env = { CATALOG_DETAIL_CORE: namespace };
    const tasks: Promise<unknown>[] = [];
    const load = vi.fn(async () => ({ id: 7 }));
    const read = () =>
      runWithCloudflareRuntimeEnv(
        env,
        () =>
          cachedCatalogRuntimeData(
            "catalog:courses-list:zh-cn",
            "kv-hit",
            "https://life.example",
            load,
          ),
        { waitUntil: (task: Promise<unknown>) => tasks.push(task) },
      );
    await read();
    await Promise.all(tasks);
    resetPublicRuntimeCacheForTest();
    load.mockRejectedValue(
      new Error("An actual cache hit must not query the origin"),
    );
    expect(await read()).toEqual({ id: 7 });
    expect(load).toHaveBeenCalledOnce();
    expect(databaseRead).not.toHaveBeenCalled();
  });

  it("an in-flight old read cannot repopulate the new generation", async () => {
    const namespace = storage();
    const env = { CATALOG_DETAIL_CORE: namespace };
    let release!: (value: string) => void;
    const pending = new Promise<string>((resolve) => {
      release = resolve;
    });
    let started!: () => void;
    const loading = new Promise<void>((resolve) => {
      started = resolve;
    });
    const read = (load: () => Promise<string>) =>
      runWithCloudflareRuntimeEnv(env, () =>
        cachedCatalogRuntimeData(
          "catalog:courses-list:zh-cn",
          "race",
          "https://life.example",
          load,
        ),
      );
    const old = read(() => {
      started();
      return pending;
    });
    await loading;
    await runWithCloudflareRuntimeEnv(env, invalidateCatalogDataCaches);
    expect(await read(async () => "new")).toBe("new");
    release("old");
    expect(await old).toBe("old");
    expect(
      await read(async () => {
        throw Error("unexpected miss");
      }),
    ).toBe("new");
  });

  it("unavailable or malformed control state bypasses caches, never the database version", async () => {
    const namespace = storage();
    namespace.get.mockRejectedValueOnce(new Error("KV unavailable"));
    const load = vi.fn(async () => 7);
    const read = () =>
      runWithCloudflareRuntimeEnv({ CATALOG_DETAIL_CORE: namespace }, () =>
        cachedCatalogRuntimeData(
          "catalog:courses-list:zh-cn",
          "fallback",
          "https://life.example",
          load,
        ),
      );
    expect(await read()).toBe(7);
    namespace.values.set(cacheGenerationKey("global"), { token: "bad" });
    expect(await read()).toBe(7);
    expect(load).toHaveBeenCalledTimes(2);
    expect(namespace.put).not.toHaveBeenCalled();
    expect(databaseRead).not.toHaveBeenCalled();
  });

  it("missing KV bypasses persistent caching and cannot acknowledge invalidation", async () => {
    await runWithCloudflareRuntimeEnv({}, async () => {
      expect(await getCatalogDetailCacheRevision()).toBeNull();
      await expect(invalidateCatalogDataCaches()).rejects.toThrow(
        "Catalog KV is required",
      );
    });
  });

  it("uses platform/resource/object keys and preserves sort precedence", () => {
    expect(cacheKey("calendar", "user:a", "ics-v2")).toBe(
      "life-ustc:cache:v1:calendar:user%3Aa:ics-v2",
    );
    expect(canonicalCacheInput({ b: 2, a: 1 })).toBe(
      canonicalCacheInput({ a: 1, b: 2 }),
    );
    expect(
      canonicalCacheInput({ order: [{ code: "asc" }, { id: "desc" }] }),
    ).not.toBe(
      canonicalCacheInput({ order: [{ id: "desc" }, { code: "asc" }] }),
    );
  });
});
