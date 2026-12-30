import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { workspaceReminderRoute } from "@/lib/api/routes/workspace-reminders";

export const PUT: RequestHandler = observedSvelteRouteWithParams(
  (request, params) => workspaceReminderRoute(request, params.id ?? ""),
);
export const DELETE: RequestHandler = PUT;
