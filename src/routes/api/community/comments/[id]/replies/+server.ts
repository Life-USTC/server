import { getCommentRepliesRoute } from "@/lib/api/routes/comments-replies-route";
import { getDemoCommentRepliesRoute } from "@/lib/api/routes/demo-catalog-read-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Continue a bounded reply preview for one comment root.
 */
export const GET: RequestHandler = ({ request, params, locals }) =>
  locals.demo
    ? getDemoCommentRepliesRoute(request, params.id, locals.locale)
    : observedApiRoute(() =>
        getCommentRepliesRoute(request, { id: params.id }),
      )(request);
