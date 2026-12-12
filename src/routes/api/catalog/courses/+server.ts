import { getCoursesRoute } from "@/lib/api/routes/academic-course-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * List courses.
 */
export const GET: RequestHandler = ({ request }) =>
  observedApiRoute(getCoursesRoute)(request);
