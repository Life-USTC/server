import { getCatalogLinksRoute } from "@/lib/api/routes/catalog-link-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List public campus links.
 */
export const GET = svelteRequestHandler(observedApiRoute(getCatalogLinksRoute));
