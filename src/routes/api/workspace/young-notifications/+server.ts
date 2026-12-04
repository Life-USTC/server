import type { RequestHandler } from "@sveltejs/kit";
import { getDemoYoungWorkspaceRoute } from "@/lib/api/routes/demo-young-workspace-route";
import { getYoungWorkspaceRoute } from "@/lib/api/routes/young-workspace-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
/**
 * List personal young-notifications.
 */
export const GET: RequestHandler = ({ request, locals }) =>
  locals.demo
    ? getDemoYoungWorkspaceRoute(request, "notifications", locals.locale)
    : observedApiRoute(() => getYoungWorkspaceRoute(request, "notifications"))(
        request,
      );
