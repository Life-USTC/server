import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { notificationPreferencesRoute } from "@/lib/api/routes/workspace-reminders";

export const GET: RequestHandler = observedSvelteRoute(
  notificationPreferencesRoute,
);
export const PUT: RequestHandler = GET;
