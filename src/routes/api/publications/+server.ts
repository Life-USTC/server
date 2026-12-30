import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getPublicationsRoute } from "@/lib/api/routes/publication-public-routes";
import type { RequestHandler } from "./$types";

/**
 * List public USTC news and notices.
 */
export const GET: RequestHandler = observedSvelteRoute(getPublicationsRoute);
