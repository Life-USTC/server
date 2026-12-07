import {
  getCloudflareCatalogGenerationNamespace,
  getCloudflareRuntimeContext,
  runCloudflareTraceSpan,
} from "@/lib/ports/runtime";
import {
  CATALOG_GENERATION_REPLICAS,
  type CatalogGenerationNamespace,
  type CatalogGenerationReplica,
  type CatalogGenerationReplicaName,
  isCatalogGeneration,
} from "./catalog-generation-protocol";
import { publishCatalogGeneration } from "./catalog-generation-publisher";
import { recordPublicDataDeadline } from "./public-data-freshness";

export type CatalogCacheScope = "global" | "section";

type CatalogGenerationSelection = {
  token: string;
  replica?: CatalogGenerationReplicaName;
};

const requestKey = Symbol.for("life-ustc.cache-generation");
const [tokyoReplica, eastReplica] = CATALOG_GENERATION_REPLICAS;
const preferredReplicas = new WeakMap<
  CatalogGenerationNamespace,
  CatalogGenerationReplica
>();

/** Carry the gateway's generation into the worker invocation for an HTML miss. */
export function setCacheGeneration(
  selection: CatalogGenerationSelection | null,
) {
  getCloudflareRuntimeContext()?.requestCache.set(
    requestKey,
    Promise.resolve(selection),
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
export function getCacheGenerationSelection() {
  const context = getCloudflareRuntimeContext();
  const existing = context?.requestCache.get(requestKey) as
    | Promise<CatalogGenerationSelection | null>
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
          return { token, replica: replica.name };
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

export async function getCacheGeneration(_scope: CatalogCacheScope = "global") {
  return (await getCacheGenerationSelection())?.token ?? null;
}

/** Publish after the database commit and before acknowledging the purge. */
export async function invalidateCatalogDataCaches() {
  await publishCatalogGeneration();

  // The publisher might race a later publication. Its own request should go
  // straight to origin instead of caching under a potentially superseded key.
  setCacheGeneration(null);
  recordPublicDataDeadline(Date.now());
}
