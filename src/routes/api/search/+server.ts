import { getGlobalSearchRoute } from "@/lib/api/routes/global-search";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Search the catalog, public news and notices, and optional workspace items.
 */
export const GET: RequestHandler = (event) =>
  svelteRequestHandler(observedApiRoute(getGlobalSearchRoute))(event);
