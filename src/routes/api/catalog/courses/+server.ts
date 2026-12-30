import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getCoursesRoute } from "@/lib/api/routes/academic-course-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getCoursesRoute);
