import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getCommentRepliesRoute } from "@/lib/api/routes/comments-replies-route";
import type { RequestHandler } from "./$types";

/**
 * Continue a bounded reply preview for one comment root.
 */
export const GET: RequestHandler = observedSvelteRouteWithParams(
  getCommentRepliesRoute,
);
