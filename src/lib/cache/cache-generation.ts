import { randomUUID } from "@/lib/crypto/web-crypto";
import {
  type CloudflareKVNamespace,
  getCloudflareCatalogDetailCoreNamespace,
  getCloudflareRuntimeContext,
  runCloudflareTraceSpan,
} from "@/lib/ports/runtime";
import { cacheKey } from "./cache-key";
import { CACHE_POLICIES } from "./cache-policy";
import { readKvJson, writeKvControl } from "./kv-cache";

export type CatalogCacheScope = "global" | "section";
type Generation = { schema: 1; token: string };
// Cache resolved metadata only: pending Worker I/O belongs to its own request.
// Both bundles share the marker cache, so local writes invalidate either reader.
type LocalGeneration = { token: string; at: number };
const runtime = globalThis as typeof globalThis & {
  __lifeUstcCacheGenerations?: WeakMap<CloudflareKVNamespace, LocalGeneration>;
};
const localGenerations =
  runtime.__lifeUstcCacheGenerations ??
  new WeakMap<CloudflareKVNamespace, LocalGeneration>();
runtime.__lifeUstcCacheGenerations = localGenerations;
// Worker gateway and SvelteKit are separate bundles in the same invocation.
const requestKey = Symbol.for("life-ustc.cache-generation");
export const cacheGenerationKey = (_scope?: CatalogCacheScope) =>
  cacheKey("control", "catalog", "global");

/** The gateway supplies its generation to the renderer so regions cannot mix. */
export function setCacheGeneration(token: string | null) {
  getCloudflareRuntimeContext()?.requestCache.set(
    requestKey,
    Promise.resolve(token),
  );
}

/** No database access: a failed control read disables persistent data reuse. */
export function getCacheGeneration(_scope: CatalogCacheScope = "global") {
  const context = getCloudflareRuntimeContext();
  const existing = context?.requestCache.get(requestKey) as
    | Promise<string | null>
    | undefined;
  if (existing) return existing;
  const result = runCloudflareTraceSpan(
    "cache.generation.read",
    { "cache.layer": "kv" },
    async (span): Promise<string | null> => {
      const namespace = getCloudflareCatalogDetailCoreNamespace();
      if (!namespace) {
        span?.setAttribute("cache.outcome", "unavailable");
        return null;
      }
      const previous = localGenerations.get(namespace);
      const now = Date.now();
      if (
        previous &&
        now >= previous.at &&
        now - previous.at < CACHE_POLICIES.catalog.freshSeconds * 1000
      ) {
        span?.setAttribute("cache.layer", "memory");
        span?.setAttribute("cache.outcome", "hit");
        return previous.token;
      }
      const remember = (token: string) => {
        // A slow read must not overwrite a post-import invalidation in this isolate.
        if (localGenerations.get(namespace) === previous) {
          localGenerations.set(namespace, { token, at: now });
        }
        return token;
      };
      try {
        const value = await readKvJson<Generation>(
          namespace,
          cacheGenerationKey(),
          CACHE_POLICIES.catalog,
        );
        if (value === null) {
          span?.setAttribute("cache.outcome", "initial");
          return remember("initial");
        }
        if (
          value.schema === 1 &&
          typeof value.token === "string" &&
          value.token.length > 0 &&
          value.token.length <= 64
        ) {
          span?.setAttribute("cache.outcome", "hit");
          return remember(value.token);
        }
        span?.setAttribute("cache.outcome", "invalid");
        return null;
      } catch {
        span?.setAttribute("cache.outcome", "error");
        return null;
      }
    },
  );
  context?.requestCache.set(requestKey, result);
  return result;
}

/** Publish after commit, before purging completed HTTP responses. */
export async function invalidateCatalogDataCaches() {
  const namespace = getCloudflareCatalogDetailCoreNamespace();
  if (!namespace)
    throw new Error("Catalog KV is required for data invalidation");
  // A unique generation fences late writes. It is never a DB revision lookup,
  // list/delete sweep, or read-modify-write transaction in eventually consistent KV.
  const value: Generation = { schema: 1, token: randomUUID() };
  await writeKvControl(namespace, cacheGenerationKey(), value);
  localGenerations.set(namespace, { token: value.token, at: Date.now() });
  setCacheGeneration(value.token);
}
