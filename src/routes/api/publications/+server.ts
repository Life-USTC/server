import { getPublicationsRoute } from "@/lib/api/routes/publication-public-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET = svelteRequestHandler(
  observedApiRoute(getPublicationsRoute),
);

/**
 * List public USTC news and notices.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
