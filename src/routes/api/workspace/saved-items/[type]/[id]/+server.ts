import type { RequestHandler } from "@sveltejs/kit";
import { savedItemsRoute } from "@/lib/api/routes/saved-items";
import { observedApiRoute } from "@/lib/log/api-observability";

export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => savedItemsRoute(request, params))(request);
export const PUT = GET;
export const DELETE = GET;
