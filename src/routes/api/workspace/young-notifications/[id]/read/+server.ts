import type { RequestHandler } from "@sveltejs/kit";
import { postYoungNotificationReadRoute } from "@/lib/api/routes/young-workspace-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
/**
 * Mark a personal activity notification read.
 */
export const POST: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    postYoungNotificationReadRoute(request, params.id ?? ""),
  )(request);
