import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { patchSubscriptionKindRoute } from "@/lib/api/routes/subscription-kind-route";

export const PATCH: RequestHandler = observedSvelteRouteWithParams(
  (request, params) => patchSubscriptionKindRoute(request, params.jwId),
);
