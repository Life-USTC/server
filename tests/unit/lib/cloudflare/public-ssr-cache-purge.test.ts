import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { logAppEventMock } = vi.hoisted(() => ({
  logAppEventMock: vi.fn(),
}));

vi.mock("@/lib/log/app-logger", () => ({ logAppEvent: logAppEventMock }));

import {
  handlePublicSsrCachePurgeRequest,
  isPublicSsrCachePurgeRequest,
  PUBLIC_SSR_CACHE_PURGE_PATH,
  PUBLIC_SSR_CACHE_PURGE_SECRET_HEADER,
  PUBLIC_SSR_CACHE_PURGE_TAGS,
  purgeCloudflareZoneCacheByTags,
  purgeEntrypointCatalogCache,
} from "@/lib/cloudflare/public-ssr-cache-purge";

const SECRET = "edge-cache-purge-secret-value";

function purgeRequest(
  headers: HeadersInit = { [PUBLIC_SSR_CACHE_PURGE_SECRET_HEADER]: SECRET },
  method = "POST",
) {
  return new Request(`https://life-ustc.test${PUBLIC_SSR_CACHE_PURGE_PATH}`, {
    headers,
    method,
  });
}

describe("public SSR cache purge endpoint", () => {
  beforeEach(() => {
    logAppEventMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the internal purge path out of the public surface", () => {
    expect(PUBLIC_SSR_CACHE_PURGE_PATH.startsWith("/_internal/")).toBe(true);
    expect(isPublicSsrCachePurgeRequest(purgeRequest())).toBe(true);
    expect(
      isPublicSsrCachePurgeRequest(
        new Request("https://life-ustc.test/catalog/courses/1"),
      ),
    ).toBe(false);
  });

  it("purges only the fixed catalog tag, never everything", async () => {
    const purge = vi.fn().mockResolvedValue({ success: true });

    await expect(purgeEntrypointCatalogCache({ purge })).resolves.toEqual({
      ok: true,
      tags: ["catalog"],
    });
    expect(purge).toHaveBeenCalledWith({ tags: ["catalog"] });
    expect(purge.mock.calls[0]?.[0]).not.toHaveProperty("purgeEverything");
    expect([...PUBLIC_SSR_CACHE_PURGE_TAGS]).toEqual(["catalog"]);
  });

  it("reports a missing entrypoint cache instead of a silent no-op", async () => {
    await expect(purgeEntrypointCatalogCache(undefined)).resolves.toEqual({
      ok: false,
      reason: "cache-unavailable",
    });
  });

  it("reports a rejected purge by code without platform error text", async () => {
    await expect(
      purgeEntrypointCatalogCache({
        purge: vi.fn().mockResolvedValue({
          errors: [{ code: 1012, message: `token ${SECRET}` }],
          success: false,
        }),
      }),
    ).resolves.toEqual({
      detail: "1012",
      ok: false,
      reason: "purge-rejected",
    });
  });

  it("requires both Cloudflare zone credentials", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    await expect(
      purgeCloudflareZoneCacheByTags({}, PUBLIC_SSR_CACHE_PURGE_TAGS),
    ).resolves.toEqual({ ok: false, reason: "cache-unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("purges the Cloudflare zone with the fixed catalog tags", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
    );

    await expect(
      purgeCloudflareZoneCacheByTags(
        { CLOUDFLARE_API_TOKEN: "token", CLOUDFLARE_ZONE_ID: "zone" },
        PUBLIC_SSR_CACHE_PURGE_TAGS,
      ),
    ).resolves.toEqual({ ok: true, tags: ["catalog"] });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.cloudflare.com/client/v4/zones/zone/purge_cache",
      expect.objectContaining({
        body: JSON.stringify({ tags: ["catalog"] }),
        method: "POST",
      }),
    );
  });

  it("rejects a request without the shared secret and never purges", async () => {
    const purge = vi.fn();

    const response = await handlePublicSsrCachePurgeRequest({
      purge,
      request: purgeRequest({}),
      secret: SECRET,
    });

    expect(response.status).toBe(401);
    expect(purge).not.toHaveBeenCalled();
  });

  it("rejects a wrong secret and never echoes either value", async () => {
    const purge = vi.fn();

    const response = await handlePublicSsrCachePurgeRequest({
      purge,
      request: purgeRequest({
        [PUBLIC_SSR_CACHE_PURGE_SECRET_HEADER]: "wrong-secret-value",
      }),
      secret: SECRET,
    });

    expect(response.status).toBe(401);
    const body = await response.text();
    expect(body).not.toContain(SECRET);
    expect(body).not.toContain("wrong-secret-value");
    expect(purge).not.toHaveBeenCalled();
  });

  it("fails closed when the secret is not configured", async () => {
    const purge = vi.fn();

    const response = await handlePublicSsrCachePurgeRequest({
      purge,
      request: purgeRequest(),
      secret: undefined,
    });

    expect(response.status).toBe(401);
    expect(purge).not.toHaveBeenCalled();
  });

  it("rejects a non-POST request from an authenticated caller", async () => {
    const purge = vi.fn();

    const response = await handlePublicSsrCachePurgeRequest({
      purge,
      request: purgeRequest(
        { [PUBLIC_SSR_CACHE_PURGE_SECRET_HEADER]: SECRET },
        "GET",
      ),
      secret: SECRET,
    });

    expect(response.status).toBe(405);
    expect(purge).not.toHaveBeenCalled();
  });

  it("purges and never stores the purge response itself", async () => {
    const response = await handlePublicSsrCachePurgeRequest({
      purge: vi.fn().mockResolvedValue({ ok: true, tags: ["catalog"] }),
      request: purgeRequest(),
      secret: SECRET,
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ purged: ["catalog"] });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("cloudflare-cdn-cache-control")).toBe(
      "no-store",
    );
    expect(logAppEventMock).toHaveBeenCalledWith(
      "info",
      "edge.cache.purge.finish",
      expect.objectContaining({ outcome: "success", tags: "catalog" }),
    );
  });

  it("publishes data invalidation before either HTTP cache purge can start", async () => {
    const order: string[] = [];
    const response = await handlePublicSsrCachePurgeRequest({
      invalidateData: async () => {
        order.push("data");
      },
      purge: async () => {
        order.push("worker");
        return { ok: true, tags: ["catalog"] };
      },
      zonePurge: async () => {
        order.push("zone");
        return { ok: true, tags: ["catalog"] };
      },
      request: purgeRequest(),
      secret: SECRET,
    });
    expect(response.status).toBe(200);
    expect(order[0]).toBe("data");
    expect(order).toHaveLength(3);
  });

  it("never acknowledges a failed data invalidation or purges HTTP caches ahead of it", async () => {
    const purge = vi.fn();
    const zonePurge = vi.fn();
    const response = await handlePublicSsrCachePurgeRequest({
      invalidateData: async () => {
        throw Error("KV write rejected");
      },
      purge,
      zonePurge,
      request: purgeRequest(),
      secret: SECRET,
    });
    expect(response.status).toBe(502);
    expect(purge).not.toHaveBeenCalled();
    expect(zonePurge).not.toHaveBeenCalled();
  });

  it("purges the entrypoint and Cloudflare zone together", async () => {
    const purge = vi.fn().mockResolvedValue({ ok: true, tags: ["catalog"] });
    const zonePurge = vi
      .fn()
      .mockResolvedValue({ ok: true, tags: ["catalog"] });

    const response = await handlePublicSsrCachePurgeRequest({
      purge,
      request: purgeRequest(),
      secret: SECRET,
      zonePurge,
    });

    expect(response.status).toBe(200);
    expect(purge).toHaveBeenCalledOnce();
    expect(zonePurge).toHaveBeenCalledOnce();
    expect(logAppEventMock).toHaveBeenCalledWith(
      "info",
      "edge.cache.purge.finish",
      expect.objectContaining({
        outcome: "success",
        source: "cloudflare-zone",
      }),
    );
  });

  it("fails the import hook when the Cloudflare zone purge fails", async () => {
    const purge = vi.fn().mockResolvedValue({ ok: true, tags: ["catalog"] });
    const zonePurge = vi
      .fn()
      .mockResolvedValue({ ok: false, reason: "purge-rejected" });

    const response = await handlePublicSsrCachePurgeRequest({
      purge,
      request: purgeRequest(),
      secret: SECRET,
      zonePurge,
    });

    expect(response.status).toBe(502);
    expect(purge).toHaveBeenCalledOnce();
    expect(zonePurge).toHaveBeenCalledOnce();
    await expect(response.json()).resolves.toEqual({
      error: "Cache purge failed",
      reason: "purge-rejected",
    });
    expect(logAppEventMock).toHaveBeenCalledWith(
      "error",
      "edge.cache.purge.error",
      expect.objectContaining({
        outcome: "error",
        source: "cloudflare-zone",
      }),
    );
  });

  it("surfaces a failed purge loudly instead of answering 2xx", async () => {
    const response = await handlePublicSsrCachePurgeRequest({
      purge: vi.fn().mockResolvedValue({ ok: false, reason: "purge-rejected" }),
      request: purgeRequest(),
      secret: SECRET,
    });

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "Cache purge failed",
      reason: "purge-rejected",
    });
    expect(logAppEventMock).toHaveBeenCalledWith(
      "error",
      "edge.cache.purge.error",
      expect.objectContaining({ outcome: "error", reason: "purge-rejected" }),
    );
  });

  it("answers 503 when the entrypoint cache binding is missing", async () => {
    const response = await handlePublicSsrCachePurgeRequest({
      purge: vi
        .fn()
        .mockResolvedValue({ ok: false, reason: "cache-unavailable" }),
      request: purgeRequest(),
      secret: SECRET,
    });

    expect(response.status).toBe(503);
  });

  it("answers 502 and logs when the RPC hop itself throws", async () => {
    const response = await handlePublicSsrCachePurgeRequest({
      purge: vi.fn().mockRejectedValue(new Error("rpc failed")),
      request: purgeRequest(),
      secret: SECRET,
    });

    expect(response.status).toBe(502);
    expect(logAppEventMock).toHaveBeenCalledWith(
      "error",
      "edge.cache.purge.error",
      expect.objectContaining({
        detail: "Error",
        reason: "purge-threw",
      }),
    );
  });

  it("classifies a thrown TypeError without echoing its message", async () => {
    const response = await handlePublicSsrCachePurgeRequest({
      purge: vi.fn().mockRejectedValue(new TypeError(`parameter 1: ${SECRET}`)),
      request: purgeRequest(),
      secret: SECRET,
    });

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "TypeError",
      error: "Cache purge failed",
      reason: "purge-threw",
    });
    expect(JSON.stringify(logAppEventMock.mock.calls)).not.toContain(SECRET);
  });

  it("describes a non-Error throw by type without echoing its value", async () => {
    const response = await handlePublicSsrCachePurgeRequest({
      purge: vi.fn().mockRejectedValue("secret-bearing-string"),
      request: purgeRequest(),
      secret: SECRET,
    });

    expect(response.status).toBe(502);
    const body = (await response.json()) as { detail: string };
    expect(body.detail).toBe("string");
    expect(JSON.stringify(body)).not.toContain("secret-bearing-string");
  });

  it("does not log or return a thrown message containing sensitive data", async () => {
    const response = await handlePublicSsrCachePurgeRequest({
      purge: vi.fn().mockRejectedValue(new Error(`private body ${SECRET}`)),
      request: purgeRequest(),
      secret: SECRET,
    });

    const body = await response.text();
    expect(body).toContain('"detail":"Error"');
    expect(body).not.toContain(SECRET);
    expect(JSON.stringify(logAppEventMock.mock.calls)).not.toContain(SECRET);
  });
});
