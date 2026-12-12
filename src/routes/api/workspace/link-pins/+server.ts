import {
  getWorkspaceLinkPinsRoute,
  postWorkspaceLinkPinRoute,
} from "@/lib/api/routes/workspace-link-pin-route";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List the current user's pinned campus links.
 */
export const GET = svelteRequestHandler(
  observedApiRoute(getWorkspaceLinkPinsRoute),
);

/**
 * Set one campus link pin.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postWorkspaceLinkPinRoute),
);
