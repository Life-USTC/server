import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import {
  getYoungSubscriptionStateRoute,
  putYoungSubscriptionRoute,
} from "@/lib/api/routes/young-workspace-routes";
export const PUT: RequestHandler = observedSvelteRouteWithParams(
  (request, params) =>
    putYoungSubscriptionRoute(request, params.youngId ?? "", "events"),
);
export const GET: RequestHandler = observedSvelteRouteWithParams(
  (request, params) =>
    getYoungSubscriptionStateRoute(request, params.youngId ?? ""),
);
