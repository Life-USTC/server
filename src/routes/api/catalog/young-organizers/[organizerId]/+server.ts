import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getYoungOrganizerDetailRoute } from "@/lib/api/routes/young-event-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRouteWithParams(
  getYoungOrganizerDetailRoute,
);
