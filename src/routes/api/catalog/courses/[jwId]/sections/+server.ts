import { getCourseSectionHistoryRoute } from "@/lib/api/routes/academic-section-history-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get complete course section history, including retired offerings.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    getCourseSectionHistoryRoute(request, { jwId: params.jwId }),
  )(request);
