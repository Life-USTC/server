import { patchAdminUserRoute } from "@/lib/api/routes/admin-users";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Update one user.
 */
export const PATCH: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => patchAdminUserRoute(request, { id: params.id }))(
    request,
  );
