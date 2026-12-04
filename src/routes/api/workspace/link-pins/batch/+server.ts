import { postWorkspaceLinkPinBatchRoute } from "@/lib/api/routes/workspace-link-pin-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Set multiple campus link pins.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postWorkspaceLinkPinBatchRoute),
);
