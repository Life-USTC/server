import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postLocaleRoute } from "@/lib/api/routes/locale";
import type { RequestHandler } from "./$types";

/**
 * Update user locale cookie.
 */
export const POST: RequestHandler = observedSvelteRoute(postLocaleRoute);
