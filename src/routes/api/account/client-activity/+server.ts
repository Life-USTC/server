import { getAccountClientActivityRoute } from "@/lib/api/routes/account-client-activity-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List activity performed by the current OAuth client for the current user.
 * Cookie sessions are intentionally not accepted by this endpoint.
 */
export const GET = svelteRequestHandler(
  observedApiRoute(getAccountClientActivityRoute),
);
