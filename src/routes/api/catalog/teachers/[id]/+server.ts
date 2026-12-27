import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getTeacherDetailRoute } from "@/lib/api/routes/academic-teacher-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRouteWithParams(
  getTeacherDetailRoute,
);
