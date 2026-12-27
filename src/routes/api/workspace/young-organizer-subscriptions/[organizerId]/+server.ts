import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import {
  getYoungOrganizerStateRoute,
  putYoungSubscriptionRoute,
} from "@/lib/api/routes/young-workspace-routes";
export const PUT: RequestHandler = observedSvelteRouteWithParams(
  (request, params) =>
    putYoungSubscriptionRoute(request, params.organizerId ?? "", "organizers"),
);
export const GET: RequestHandler = observedSvelteRouteWithParams(
  (request, params) =>
    getYoungOrganizerStateRoute(request, params.organizerId ?? ""),
);
