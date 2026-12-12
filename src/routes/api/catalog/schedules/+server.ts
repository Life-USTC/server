import { getSchedulesRoute } from "@/lib/api/routes/academic-schedule-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List schedules.
 */
export const GET = svelteRequestHandler(observedApiRoute(getSchedulesRoute));
