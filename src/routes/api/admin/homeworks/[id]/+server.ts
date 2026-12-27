import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { deleteAdminHomeworkRoute } from "@/lib/api/routes/admin-homework-delete-route";
import type { RequestHandler } from "./$types";

export const DELETE: RequestHandler = observedSvelteRouteWithParams(
  deleteAdminHomeworkRoute,
);
