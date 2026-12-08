import { getYoungEventDetailRoute } from "@/lib/api/routes/young-event-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/** Get the structured detail for a second-classroom (Young) signup event. */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    getYoungEventDetailRoute(
      request,
      { youngId: params.youngId },
      "structured",
    ),
  )(request);
