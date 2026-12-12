import { getCloudflareTaskScheduler } from "@/lib/adapters/cloudflare-runtime";
import { getUserCalendarRoute } from "@/lib/api/routes/calendars";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Deliver a token-bearing personal calendar feed.
 */
export const GET: RequestHandler = ({ request, params, platform }) =>
  observedApiRoute(() =>
    getUserCalendarRoute(
      request,
      { userId: params.credential },
      { defer: getCloudflareTaskScheduler(platform) },
    ),
  )(request);
