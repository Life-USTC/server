import type { RequestHandler } from "@sveltejs/kit";
import { observedApiRoute } from "@/lib/log/api-observability-wrapper";
import type { LayoutParams } from "$app/types";
import { svelteRequestHandler } from "./svelte-route";

type HandlerResult = Response | Promise<Response>;

export function observedSvelteRoute(
  handler: (request: Request) => HandlerResult,
): RequestHandler {
  return svelteRequestHandler(observedApiRoute(handler));
}

export function observedSvelteRouteWithParams<Params extends LayoutParams<"/">>(
  handler: (request: Request, params: Params) => HandlerResult,
): RequestHandler<Params> {
  const observed = observedApiRoute(handler);
  return ({ request, params }) => observed(request, params);
}
