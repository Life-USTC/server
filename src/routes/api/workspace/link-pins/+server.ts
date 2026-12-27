import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import {
  getWorkspaceLinkPinsRoute,
  postWorkspaceLinkPinRoute,
} from "@/lib/api/routes/workspace-link-pin-route";

export const GET = observedSvelteRoute(getWorkspaceLinkPinsRoute);

export const POST = observedSvelteRoute(postWorkspaceLinkPinRoute);
