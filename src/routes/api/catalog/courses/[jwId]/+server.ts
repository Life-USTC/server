import { getCourseDetailRoute } from "@/lib/api/routes/academic-course-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get course.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => getCourseDetailRoute(request, { jwId: params.jwId }))(
    request,
  );
