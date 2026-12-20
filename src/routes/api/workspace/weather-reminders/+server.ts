import type { RequestHandler } from "@sveltejs/kit";
import { weatherRemindersRoute } from "@/lib/api/routes/workspace-reminders";
import { observedApiRoute } from "@/lib/log/api-observability";

export const GET: RequestHandler = ({ request }) =>
  observedApiRoute(() => weatherRemindersRoute(request))(request);
export const PUT: RequestHandler = GET;
