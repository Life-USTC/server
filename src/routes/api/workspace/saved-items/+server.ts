import type { RequestHandler } from "@sveltejs/kit";
import { savedItemsRoute } from "@/lib/api/routes/saved-items";
import { observedApiRoute } from "@/lib/log/api-observability";

export const GET: RequestHandler = ({ request }) =>
  observedApiRoute(() => savedItemsRoute(request))(request);
