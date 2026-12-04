import { getTeacherDetailRoute } from "@/lib/api/routes/academic-teacher-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get teacher.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => getTeacherDetailRoute(request, { id: params.id }))(
    request,
  );
