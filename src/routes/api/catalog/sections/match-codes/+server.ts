import { postSectionMatchCodesRoute } from "@/lib/api/routes/academic-section-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Match section codes.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postSectionMatchCodesRoute),
);
