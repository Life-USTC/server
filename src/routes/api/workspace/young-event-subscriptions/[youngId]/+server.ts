import type { RequestHandler } from "@sveltejs/kit";
import { getDemoYoungSubscriptionStateRoute } from "@/lib/api/routes/demo-young-workspace-route";
import {
  getYoungSubscriptionStateRoute,
  putYoungSubscriptionRoute,
} from "@/lib/api/routes/young-workspace-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
/**
 * Set personal events subscription state. This does not register attendance.
 */
export const PUT: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    putYoungSubscriptionRoute(request, params.youngId ?? "", "events"),
  )(request);
/**
 * Read personal activity subscription state.
 */
export const GET: RequestHandler = ({ request, params, locals }) =>
  locals.demo
    ? getDemoYoungSubscriptionStateRoute("events", params.youngId ?? "")
    : observedApiRoute(() =>
        getYoungSubscriptionStateRoute(request, params.youngId ?? ""),
      )(request);
