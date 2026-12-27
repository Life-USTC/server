import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { workspaceRemindersRoute } from "@/lib/api/routes/workspace-reminders";

export const GET: RequestHandler = observedSvelteRoute(workspaceRemindersRoute);
export const POST: RequestHandler = GET;
