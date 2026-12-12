import { patchAdminDescriptionRoute } from "@/lib/api/routes/admin-description-update-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Update one description from moderation.
 */
export const PATCH: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    patchAdminDescriptionRoute(request, { id: params.id }),
  )(request);
