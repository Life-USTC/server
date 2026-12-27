import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getGlobalSearchRoute } from "@/lib/api/routes/global-search";
import type { RequestHandler } from "./$types";

/**
 * Search the catalog, public news and notices, and optional workspace items.
 */
export const GET: RequestHandler = observedSvelteRoute(getGlobalSearchRoute);
