import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import {
  setCacheGeneration,
  validateRenderedCatalogGeneration,
} from "@/lib/cache/cache-generation";
import { CATALOG_EDGE_CACHE_TAG } from "@/lib/catalog-edge-cache-tag";
import { setPrivateCacheDefaults } from "@/lib/http-cache-control";

function preventSharedStorage(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.delete("CDN-Cache-Control");
  setPrivateCacheDefaults(headers);
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

/** A purge does not stop an in-flight renderer from filling the entry again. */
export async function renderCatalogWithVerifiedGeneration(
  render: () => Promise<Response>,
  env: unknown,
  executionContext: unknown,
) {
  const response = await render();
  if (
    response.headers.get("Cache-Tag") !== CATALOG_EDGE_CACHE_TAG ||
    !/\bs-maxage=[1-9]/i.test(response.headers.get("Cache-Control") ?? "")
  )
    return response;
  const generation = await validateRenderedCatalogGeneration();
  if (!generation || generation.matches) return response;
  if (generation.current === null) return preventSharedStorage(response);

  await response.body?.cancel();
  // Read the committed facts directly while the cache generation is changing.
  const replacement = await runWithCloudflareRuntimeEnv(
    env,
    () => {
      setCacheGeneration(null);
      return render();
    },
    executionContext,
    { inheritRequestState: false },
  );
  return preventSharedStorage(replacement);
}
