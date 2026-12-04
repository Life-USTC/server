import { getAdminCommentsRoute } from "@/lib/api/routes/admin-comments-list-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List moderation comments.
 */
export const GET = svelteRequestHandler(
  observedApiRoute(getAdminCommentsRoute),
);
