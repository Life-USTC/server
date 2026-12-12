import { deleteCommentBatchRoute } from "@/lib/api/routes/comment-batch-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Delete multiple comments owned by the current user.
 */
export const DELETE = svelteRequestHandler(
  observedApiRoute(deleteCommentBatchRoute),
);
