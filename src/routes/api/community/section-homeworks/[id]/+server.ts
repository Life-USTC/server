import { getDemoHomeworkDetailRoute } from "@/lib/api/routes/demo-homework-read-routes";
import { getHomeworkDetailRoute } from "@/lib/api/routes/homework-detail-read-route";
import {
  deleteHomeworkRoute,
  patchHomeworkRoute,
} from "@/lib/api/routes/homework-mutation-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Read one shared section homework with its detail relations and audit history.
 */
export const GET: RequestHandler = ({ request, params, locals }) =>
  locals.demo
    ? getDemoHomeworkDetailRoute(request, params.id, locals.locale)
    : observedApiRoute(() =>
        getHomeworkDetailRoute(request, { id: params.id }),
      )(request);

/**
 * Update one shared section homework.
 */
export const PATCH: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => patchHomeworkRoute(request, { id: params.id }))(
    request,
  );

/**
 * Soft delete a shared section homework as its unsuspended creator.
 * Administrators deleting another creator's homework must use the admin moderation endpoint.
 */
export const DELETE: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => deleteHomeworkRoute(request, { id: params.id }))(
    request,
  );
