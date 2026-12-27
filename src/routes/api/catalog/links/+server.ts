import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getCatalogLinksRoute } from "@/lib/api/routes/catalog-link-routes";

/**
 * List public campus links.
 */
export const GET = observedSvelteRoute(getCatalogLinksRoute);
