import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getCatalogLinkVisitRoute } from "@/lib/api/routes/catalog-link-visit-routes";

/**
 * Resolve a public campus link and record an authenticated visit.
 */
export const GET = observedSvelteRoute(getCatalogLinkVisitRoute);
