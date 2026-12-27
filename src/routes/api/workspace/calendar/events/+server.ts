import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getPersonalCalendarRoute } from "@/lib/api/routes/young-workspace-routes";
import type { RequestHandler } from "./$types";
export const GET: RequestHandler = observedSvelteRoute(
  getPersonalCalendarRoute,
);
