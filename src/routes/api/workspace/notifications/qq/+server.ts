import type { RequestHandler } from "@sveltejs/kit";
import { getQQDeliveriesRoute } from "@/lib/api/routes/workspace-notifications";
import { observedApiRoute } from "@/lib/log/api-observability";

export const GET: RequestHandler = ({ request }) =>
  observedApiRoute(() => getQQDeliveriesRoute(request))(request);
