import { getSectionsRoute } from "@/lib/api/routes/academic-section-routes";
import { observedApiRoute } from "@/lib/log/api-observability";

import type { RequestHandler } from "./$types";

/**
 * List sections.
 */
export const GET: RequestHandler = ({ request }) =>
  observedApiRoute(getSectionsRoute)(request);
