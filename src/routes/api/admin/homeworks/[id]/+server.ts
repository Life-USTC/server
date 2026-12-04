import { deleteAdminHomeworkRoute } from "@/lib/api/routes/admin-homework-delete-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Delete one homework.
 */
export const DELETE: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => deleteAdminHomeworkRoute(request, { id: params.id }))(
    request,
  );
