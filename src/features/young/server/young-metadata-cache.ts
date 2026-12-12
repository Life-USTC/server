import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { getCacheGenerationSelection } from "@/lib/cache/cache-generation";
import { CATALOG_GENERATION_REPLICAS } from "@/lib/cache/catalog-generation-protocol";
import { getCanonicalOrigin } from "@/lib/site-url";

type YoungMetadataNamespace =
  | "catalog:young-source"
  | "catalog:young-event-categories"
  | "catalog:young-organizer-options";

export async function cachedYoungMetadata<T>(
  namespace: YoungMetadataNamespace,
  key: string,
  load: () => Promise<T>,
) {
  const generation = await getCacheGenerationSelection();
  const [tokyoReplica] = CATALOG_GENERATION_REPLICAS;
  // Nearby database reads can fill the colo cache without a cross-colo lookup.
  return cachedCatalogRuntimeData(namespace, key, getCanonicalOrigin(), load, {
    cacheInKv: generation?.replica !== tokyoReplica.name,
  });
}
