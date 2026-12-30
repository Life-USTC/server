import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getDescriptionRoute } from "@/lib/api/routes/description-read-route";
import { postDescriptionRoute } from "@/lib/api/routes/description-upsert-route";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getDescriptionRoute);
/**
 * Upsert description.
 */
export const POST = observedSvelteRoute(postDescriptionRoute);
