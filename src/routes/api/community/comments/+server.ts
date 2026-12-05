import { postCommentRoute } from "@/lib/api/routes/comments-create-route";
import { getCommentsRoute } from "@/lib/api/routes/comments-list-route";
import { getDemoCommentsRoute } from "@/lib/api/routes/demo-catalog-read-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * List comments.
 */
export const GET: RequestHandler = (event) =>
  event.locals.demo
    ? getDemoCommentsRoute(event.request, event.locals.locale)
    : svelteRequestHandler(observedApiRoute(getCommentsRoute))(event);
/**
 * Create one comment.
 */
export const POST = svelteRequestHandler(observedApiRoute(postCommentRoute));
