import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getActionableOverviewRoute } from "@/lib/api/routes/workspace-actionable-overview-route";

export const GET = observedSvelteRoute(getActionableOverviewRoute);
