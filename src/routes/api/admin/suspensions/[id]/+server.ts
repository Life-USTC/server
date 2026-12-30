import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { patchAdminSuspensionRoute } from "@/lib/api/routes/admin-suspensions";
import type { RequestHandler } from "./$types";

/**
 * Lift one suspension.
 */
export const PATCH: RequestHandler = observedSvelteRouteWithParams(
  patchAdminSuspensionRoute,
);
