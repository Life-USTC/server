import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { patchAdminUserRoute } from "@/lib/api/routes/admin-users";
import type { RequestHandler } from "./$types";

export const PATCH: RequestHandler =
  observedSvelteRouteWithParams(patchAdminUserRoute);
