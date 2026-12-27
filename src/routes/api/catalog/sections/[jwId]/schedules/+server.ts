import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getSectionSchedulesRoute } from "@/lib/api/routes/academic-section-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRouteWithParams(
  getSectionSchedulesRoute,
);
