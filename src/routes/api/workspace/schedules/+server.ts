import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getMySubscribedSchedulesRoute } from "@/lib/api/routes/subscribed-schedule-routes";

export const GET = observedSvelteRoute(getMySubscribedSchedulesRoute);
