import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postWorkspaceLinkPinBatchRoute } from "@/lib/api/routes/workspace-link-pin-route";

export const POST = observedSvelteRoute(postWorkspaceLinkPinBatchRoute);
