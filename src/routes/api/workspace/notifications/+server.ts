import type { RequestHandler } from "@sveltejs/kit";
import { getWorkspaceNotificationsRoute } from "@/lib/api/routes/workspace-notifications";
import { observedApiRoute } from "@/lib/log/api-observability";

/** List personal campus notifications. */
export const GET: RequestHandler = ({ request }) =>
  observedApiRoute(() => getWorkspaceNotificationsRoute(request))(request);
