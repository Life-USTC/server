import { getCloudflareTaskScheduler } from "@/lib/adapters/cloudflare-runtime";
import { getDemoPublicationImageRoute } from "@/lib/api/routes/demo-publication-route";
import { getPublicPublicationImageRoute } from "@/lib/api/routes/publication-public-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET: RequestHandler = async ({ request, params, platform }) => {
  const response = await observedApiRoute(() =>
    getPublicPublicationImageRoute(
      request,
      { hash: params.hash },
      { defer: getCloudflareTaskScheduler(platform) },
    ),
  )(request);
  if (response.status >= 400) {
    response.headers.set("Cache-Control", "no-store");
  }
  return response;
};

/**
 * Lazily fetch and cache an image referenced by a public publication's
 * Markdown body.
 */
export const GET: RequestHandler = (event) =>
  event.locals.demo
    ? getDemoPublicationImageRoute(event.request, event.params.hash)
    : ordinaryGET(event);
