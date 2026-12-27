import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getSemesterSectionIndexRoute } from "@/lib/api/routes/academic-metadata-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRouteWithParams(
  (request, params) => getSemesterSectionIndexRoute(request, params.jwId),
);
