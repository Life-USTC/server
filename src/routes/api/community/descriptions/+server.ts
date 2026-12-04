import { getDemoDescriptionRoute } from "@/lib/api/routes/demo-catalog-read-routes";
import { getDescriptionRoute } from "@/lib/api/routes/description-read-route";
import { postDescriptionRoute } from "@/lib/api/routes/description-upsert-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get description history.
 */
export const GET: RequestHandler = (event) =>
  event.locals.demo
    ? getDemoDescriptionRoute(event.request, event.locals.locale)
    : svelteRequestHandler(observedApiRoute(getDescriptionRoute))(event);
/**
 * Upsert description.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postDescriptionRoute),
);
