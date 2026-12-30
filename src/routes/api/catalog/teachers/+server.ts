import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getTeachersRoute } from "@/lib/api/routes/academic-teacher-routes";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getTeachersRoute);
