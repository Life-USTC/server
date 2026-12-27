import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getSectionsRoute } from "@/lib/api/routes/academic-section-routes";

import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getSectionsRoute);
