import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { postWorkspaceNotificationReadRoute } from "@/lib/api/routes/workspace-notifications";

/** Mark one campus notification read. */
export const POST: RequestHandler = observedSvelteRouteWithParams(
  (request, params) =>
    postWorkspaceNotificationReadRoute(request, params.id ?? ""),
);
