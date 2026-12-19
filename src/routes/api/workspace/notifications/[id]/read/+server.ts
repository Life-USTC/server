import type { RequestHandler } from "@sveltejs/kit";
import { postWorkspaceNotificationReadRoute } from "@/lib/api/routes/workspace-notifications";
import { observedApiRoute } from "@/lib/log/api-observability";

/** Mark one campus notification read. */
export const POST: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    postWorkspaceNotificationReadRoute(request, params.id ?? ""),
  )(request);
