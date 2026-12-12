import type { RequestHandler } from "@sveltejs/kit";
import { patchSubscriptionKindRoute } from "@/lib/api/routes/subscription-kind-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Update an existing subscription's personal kind.
 */
export const PATCH: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => patchSubscriptionKindRoute(request, params.jwId))(
    request,
  );
