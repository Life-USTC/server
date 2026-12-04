import { getSectionScheduleGroupsRoute } from "@/lib/api/routes/academic-section-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get schedule groups.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    getSectionScheduleGroupsRoute(request, { jwId: params.jwId }),
  )(request);
