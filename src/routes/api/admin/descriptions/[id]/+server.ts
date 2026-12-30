import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { patchAdminDescriptionRoute } from "@/lib/api/routes/admin-description-update-route";
import type { RequestHandler } from "./$types";

export const PATCH: RequestHandler = observedSvelteRouteWithParams(
  patchAdminDescriptionRoute,
);
