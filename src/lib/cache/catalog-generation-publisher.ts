import { getCloudflareCatalogGenerationNamespace } from "@/lib/ports/runtime";
import {
  CATALOG_GENERATION_AUTHORITY,
  isCatalogGeneration,
} from "./catalog-generation-protocol";

/** Publish a committed write to all replicas before completing invalidation. */
export async function publishCatalogGeneration() {
  const namespace = getCloudflareCatalogGenerationNamespace();
  if (!namespace)
    throw new Error("Catalog generation namespace is unavailable");
  const { name, locationHint } = CATALOG_GENERATION_AUTHORITY;
  const record = await namespace.getByName(name, { locationHint }).publish();
  if (!isCatalogGeneration(record))
    throw new Error("Invalid catalog generation");
}
