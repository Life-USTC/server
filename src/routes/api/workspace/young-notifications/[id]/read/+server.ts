import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { postYoungNotificationReadRoute } from "@/lib/api/routes/young-workspace-routes";
export const POST: RequestHandler = observedSvelteRouteWithParams(
  (request, params) => postYoungNotificationReadRoute(request, params.id ?? ""),
);
