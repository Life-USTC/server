import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getCourseSectionHistoryRoute } from "@/lib/api/routes/academic-section-history-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRouteWithParams(
  getCourseSectionHistoryRoute,
);
