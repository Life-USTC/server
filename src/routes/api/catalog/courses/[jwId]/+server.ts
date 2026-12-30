import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getCourseDetailRoute } from "@/lib/api/routes/academic-course-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler =
  observedSvelteRouteWithParams(getCourseDetailRoute);
