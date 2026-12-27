import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getQQDeliveriesRoute } from "@/lib/api/routes/workspace-notifications";

export const GET: RequestHandler = observedSvelteRoute(getQQDeliveriesRoute);
