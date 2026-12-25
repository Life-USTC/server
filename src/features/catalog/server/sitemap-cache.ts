import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { sha256Base64Url } from "@/lib/crypto/web-crypto";
import { getCanonicalOrigin } from "@/lib/site-url";
import { buildSitemapDocuments } from "./sitemap-xml";

type SitemapDocument = {
  body: string;
  etag: string;
};

async function generateSitemap(
  loadUrls: () => Promise<readonly string[]>,
): Promise<SitemapDocument[]> {
  const documents = buildSitemapDocuments(
    getCanonicalOrigin(),
    await loadUrls(),
  );
  return Promise.all(
    documents.map(async (body) => ({
      body,
      etag: `"sha256-${await sha256Base64Url(body)}"`,
    })),
  );
}

export async function getCachedSitemap(
  loadUrls: () => Promise<readonly string[]>,
) {
  return cachedCatalogRuntimeData(
    "sitemap",
    "sitemap:documents:v2",
    getCanonicalOrigin(),
    () => generateSitemap(loadUrls),
    { cacheInKv: true },
  );
}
