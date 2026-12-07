import {
  getCloudflareCatalogGenerationNamespace,
  getCloudflareRuntimeContext,
  runCloudflareTraceSpan,
} from "@/lib/ports/runtime";
import {
  CATALOG_GENERATION_AUTHORITY,
  CATALOG_GENERATION_REPLICAS,
  type CatalogGenerationNamespace,
  type CatalogGenerationReplica,
  isCatalogGeneration,
} from "./catalog-generation-protocol";
import { recordPublicDataDeadline } from "./public-data-freshness";

export type CatalogCacheScope = "global" | "section";

const requestKey = Symbol.for("life-ustc.cache-generation");
const [tokyoReplica, eastReplica] = CATALOG_GENERATION_REPLICAS;
const preferredReplicas = new WeakMap<
  CatalogGenerationNamespace,
  CatalogGenerationReplica
>();

/** Carry the gateway's generation into the worker invocation for an HTML miss. */
export function setCacheGeneration(token: string | null) {
  getCloudflareRuntimeContext()?.requestCache.set(
    requestKey,
    Promise.resolve(token),
  );
}

async function readReplica(
  namespace: CatalogGenerationNamespace,
  replica: CatalogGenerationReplica,
) {
  const record = await namespace
    .getByName(replica.name, { locationHint: replica.locationHint })
    .read();
  if (!isCatalogGeneration(record)) {
    throw new Error("Catalog generation replica is not initialized");
  }
  return { replica, token: record.token };
}

async function readGeneration(namespace: CatalogGenerationNamespace) {
  const preference = preferredReplicas.get(namespace);
  if (preference) {
    try {
      return await readReplica(namespace, preference);
    } catch {
      if (preferredReplicas.get(namespace) === preference) {
        preferredReplicas.delete(namespace);
      }
      // The failed replica has already answered this request. Try its peer.
      const peer = preference === tokyoReplica ? eastReplica : tokyoReplica;
      const result = await readReplica(namespace, peer);
      preferredReplicas.set(namespace, peer);
      return result;
    }
  }

  // Remember the faster endpoint, never its generation. Worker placement can
  // differ from the ingress colo, so choose based on actual RPC completion.
  const result = await Promise.any(
    CATALOG_GENERATION_REPLICAS.map((replica) =>
      readReplica(namespace, replica),
    ),
  );
  preferredReplicas.set(namespace, result.replica);
  return result;
}

/** A request shares one authoritative generation across all catalog reads. */
export function getCacheGeneration(_scope: CatalogCacheScope = "global") {
  const context = getCloudflareRuntimeContext();
  const existing = context?.requestCache.get(requestKey) as
    | Promise<string | null>
    | undefined;
  if (existing) return existing;

  const result = runCloudflareTraceSpan(
    "cache.generation.read",
    { "cache.layer": "durable-object" },
    async (span) => {
      const namespace = getCloudflareCatalogGenerationNamespace();
      if (namespace) {
        try {
          const { token, replica } = await readGeneration(namespace);
          span?.setAttribute("cache.outcome", "hit");
          span?.setAttribute("cache.replica", replica.name);
          return token;
        } catch {
          span?.setAttribute("cache.outcome", "error");
        }
      } else {
        span?.setAttribute("cache.outcome", "unavailable");
      }
      recordPublicDataDeadline(Date.now());
      return null;
    },
  );
  context?.requestCache.set(requestKey, result);
  return result;
}

/** Publish after the database commit and before acknowledging the purge. */
export async function invalidateCatalogDataCaches() {
  const namespace = getCloudflareCatalogGenerationNamespace();
  if (!namespace)
    throw new Error("Catalog generation namespace is unavailable");
  const authority = CATALOG_GENERATION_AUTHORITY;
  const record = await namespace
    .getByName(authority.name, { locationHint: authority.locationHint })
    .reserve();
  if (!isCatalogGeneration(record))
    throw new Error("Invalid catalog generation");

  const replicas = await Promise.all(
    CATALOG_GENERATION_REPLICAS.map((replica) =>
      namespace
        .getByName(replica.name, { locationHint: replica.locationHint })
        .apply(record),
    ),
  );
  if (
    !replicas.every(
      (applied) =>
        isCatalogGeneration(applied) &&
        (applied.serial > record.serial ||
          (applied.serial === record.serial && applied.token === record.token)),
    )
  ) {
    throw new Error("Catalog generation publication was not acknowledged");
  }

  // The publisher might race a later publication. Its own request should go
  // straight to origin instead of caching under a potentially superseded key.
  setCacheGeneration(null);
  recordPublicDataDeadline(Date.now());
}
