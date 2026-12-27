import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { patchAdminCommentRoute } from "@/lib/api/routes/admin-comment-update-route";
import type { RequestHandler } from "./$types";

/**
 * Moderate one comment.
 */
export const PATCH: RequestHandler = observedSvelteRouteWithParams(
  patchAdminCommentRoute,
);
