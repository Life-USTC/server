import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { savedItemsRoute } from "@/lib/api/routes/saved-items";

export const GET: RequestHandler = observedSvelteRoute(savedItemsRoute);
