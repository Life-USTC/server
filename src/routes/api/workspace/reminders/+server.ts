import type { RequestHandler } from "@sveltejs/kit";
import { workspaceRemindersRoute } from "@/lib/api/routes/workspace-reminders";
import { observedApiRoute } from "@/lib/log/api-observability";

export const GET: RequestHandler = ({ request }) =>
  observedApiRoute(() => workspaceRemindersRoute(request))(request);
export const POST: RequestHandler = GET;
