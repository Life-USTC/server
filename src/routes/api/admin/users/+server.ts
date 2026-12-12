import { getAdminUsersRoute } from "@/lib/api/routes/admin-users";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List users.
 */
export const GET = svelteRequestHandler(observedApiRoute(getAdminUsersRoute));
