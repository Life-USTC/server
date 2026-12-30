import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getAccountClientActivityRoute } from "@/lib/api/routes/account-client-activity-route";

/**
 * List activity performed by the current OAuth client for the current user.
 * Cookie sessions are intentionally not accepted by this endpoint.
 */
export const GET = observedSvelteRoute(getAccountClientActivityRoute);
