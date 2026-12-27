import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { weatherRemindersRoute } from "@/lib/api/routes/workspace-reminders";

export const GET: RequestHandler = observedSvelteRoute(weatherRemindersRoute);
export const PUT: RequestHandler = GET;
