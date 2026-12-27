import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import {
  deleteCommentReactionRoute,
  postCommentReactionRoute,
} from "@/lib/api/routes/comment-mutation-routes";
import type { RequestHandler } from "./$types";

/**
 * Add one reaction to a comment.
 */
export const POST: RequestHandler = observedSvelteRouteWithParams(
  postCommentReactionRoute,
);

export const DELETE: RequestHandler = observedSvelteRouteWithParams(
  deleteCommentReactionRoute,
);
