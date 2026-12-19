import type { RequestHandler } from "@sveltejs/kit";
import { workspaceReminderRoute } from "@/lib/api/routes/workspace-reminders";
import { observedApiRoute } from "@/lib/log/api-observability";

export const PUT: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => workspaceReminderRoute(request, params.id ?? ""))(
    request,
  );
export const DELETE: RequestHandler = PUT;
