import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getSchedulesRoute } from "@/lib/api/routes/academic-schedule-routes";

export const GET = observedSvelteRoute(getSchedulesRoute);
