import { getTeachersRoute } from "@/lib/api/routes/academic-teacher-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * List teachers.
 */
export const GET: RequestHandler = ({ request }) =>
  observedApiRoute(getTeachersRoute)(request);
