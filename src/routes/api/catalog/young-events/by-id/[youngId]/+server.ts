import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getYoungEventDetailRoute } from "@/lib/api/routes/young-event-routes";
import type { RequestHandler } from "./$types";

/** Get the structured detail for a second-classroom (Young) signup event. */
export const GET: RequestHandler = observedSvelteRouteWithParams(
  (request, params) =>
    getYoungEventDetailRoute(
      request,
      { youngId: params.youngId },
      "structured",
    ),
);
