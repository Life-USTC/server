import { getAdminDescriptionsRoute } from "@/lib/api/routes/admin-descriptions";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List descriptions.
 */
export const GET = svelteRequestHandler(
  observedApiRoute(getAdminDescriptionsRoute),
);
