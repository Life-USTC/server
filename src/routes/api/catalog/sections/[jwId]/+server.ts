import { getSectionDetailRoute } from "@/lib/api/routes/academic-section-routes";
import { getDemoSectionDetailRoute } from "@/lib/api/routes/demo-catalog-read-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get section.
 */
export const GET: RequestHandler = ({ request, params, locals }) =>
  locals.demo
    ? getDemoSectionDetailRoute(request, params.jwId, locals.locale)
    : observedApiRoute(() =>
        getSectionDetailRoute(request, { jwId: params.jwId }),
      )(request);
