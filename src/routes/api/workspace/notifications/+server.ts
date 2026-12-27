import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getWorkspaceNotificationsRoute } from "@/lib/api/routes/workspace-notifications";

/** List personal campus notifications. */
export const GET: RequestHandler = observedSvelteRoute(
  getWorkspaceNotificationsRoute,
);
