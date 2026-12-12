import { postCommentRoute } from "@/lib/api/routes/comments-create-route";
import { getCommentsRoute } from "@/lib/api/routes/comments-list-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * List comments.
 */
export const GET: RequestHandler = (event) =>
  svelteRequestHandler(observedApiRoute(getCommentsRoute))(event);
/**
 * Create one comment.
 */
export const POST = svelteRequestHandler(observedApiRoute(postCommentRoute));
