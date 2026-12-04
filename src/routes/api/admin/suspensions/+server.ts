import {
  getAdminSuspensionsRoute,
  postAdminSuspensionRoute,
} from "@/lib/api/routes/admin-suspensions";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List suspensions.
 */
export const GET = svelteRequestHandler(
  observedApiRoute(getAdminSuspensionsRoute),
);
/**
 * Create suspension for one user.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postAdminSuspensionRoute),
);
