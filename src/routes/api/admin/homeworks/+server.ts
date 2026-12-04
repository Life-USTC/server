import { getAdminHomeworksRoute } from "@/lib/api/routes/admin-homeworks-list-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List moderation homeworks.
 */
export const GET = svelteRequestHandler(
  observedApiRoute(getAdminHomeworksRoute),
);
