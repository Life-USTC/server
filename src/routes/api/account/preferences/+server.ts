import { postLocaleRoute } from "@/lib/api/routes/locale";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Update user locale cookie.
 */
export const POST: RequestHandler = (event) =>
  svelteRequestHandler(observedApiRoute(postLocaleRoute))(event);
