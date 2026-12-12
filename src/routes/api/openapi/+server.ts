import { getOpenApiRoute } from "@/lib/api/routes/openapi";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get OpenAPI document.
 */
export const GET: RequestHandler = ({ request }) =>
  observedApiRoute(getOpenApiRoute)(request);
