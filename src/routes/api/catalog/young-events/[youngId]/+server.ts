import { getDemoYoungEventRoute } from "@/lib/api/routes/demo-young-route";
import { getYoungEventDetailRoute } from "@/lib/api/routes/young-event-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get a second-classroom (Young) signup event.
 */
export const GET: RequestHandler = ({ request, params, locals }) =>
  locals.demo
    ? getDemoYoungEventRoute(request, locals.locale, params.youngId)
    : observedApiRoute(() =>
        getYoungEventDetailRoute(request, { youngId: params.youngId }),
      )(request);
