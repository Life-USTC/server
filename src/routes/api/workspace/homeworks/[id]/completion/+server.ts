import { putHomeworkCompletionRoute } from "@/lib/api/routes/homework-completion";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Update homework completion.
 */
export const PUT: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    putHomeworkCompletionRoute(request, { id: params.id }),
  )(request);
