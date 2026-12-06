import { getYoungEventImageRoute } from "@/lib/api/routes/young-event-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Legacy event-poster resolver; prefer /api/catalog/young-events/by-id/{youngId}/image.
 * Event ID images requires the canonical resolver: /images/image retains its
 * existing immutable inline-image meaning.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    getYoungEventImageRoute(request, { youngId: params.youngId }),
  )(request);
