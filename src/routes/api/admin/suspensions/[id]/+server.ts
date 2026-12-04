import { patchAdminSuspensionRoute } from "@/lib/api/routes/admin-suspensions";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Lift one suspension.
 */
export const PATCH: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => patchAdminSuspensionRoute(request, { id: params.id }))(
    request,
  );
