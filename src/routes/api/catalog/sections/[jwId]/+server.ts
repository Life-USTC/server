import { getSectionDetailRoute } from "@/lib/api/routes/academic-section-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get section.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => getSectionDetailRoute(request, { jwId: params.jwId }))(
    request,
  );
