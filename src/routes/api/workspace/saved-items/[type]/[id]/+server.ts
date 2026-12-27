import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { savedItemsRoute } from "@/lib/api/routes/saved-items";

export const GET: RequestHandler =
  observedSvelteRouteWithParams(savedItemsRoute);
export const PUT = GET;
export const DELETE = GET;
