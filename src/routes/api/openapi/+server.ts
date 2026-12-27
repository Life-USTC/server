import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getOpenApiRoute } from "@/lib/api/routes/openapi";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getOpenApiRoute);
