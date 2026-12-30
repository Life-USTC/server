import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getHomeworkDetailRoute } from "@/lib/api/routes/homework-detail-read-route";
import {
  deleteHomeworkRoute,
  patchHomeworkRoute,
} from "@/lib/api/routes/homework-mutation-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRouteWithParams(
  getHomeworkDetailRoute,
);

export const PATCH: RequestHandler =
  observedSvelteRouteWithParams(patchHomeworkRoute);

/**
 * Soft delete a shared section homework as its unsuspended creator.
 * Administrators deleting another creator's homework must use the admin moderation endpoint.
 */
export const DELETE: RequestHandler =
  observedSvelteRouteWithParams(deleteHomeworkRoute);
