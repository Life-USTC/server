import { getAccountProfileRoute } from "@/lib/api/routes/account-profile-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get the current account profile.
 */
export const GET: RequestHandler = (event) =>
  svelteRequestHandler(observedApiRoute(getAccountProfileRoute))(event);
