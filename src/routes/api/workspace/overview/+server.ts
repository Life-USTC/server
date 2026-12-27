import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getMyCompactOverviewRoute } from "@/lib/api/routes/workspace-overview-route";

export const GET = observedSvelteRoute(getMyCompactOverviewRoute);
