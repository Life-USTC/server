import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import {
  deleteUploadRoute,
  patchUploadRoute,
} from "@/lib/api/routes/upload-management-routes";
import type { RequestHandler } from "./$types";

/**
 * Rename one upload.
 */
export const PATCH: RequestHandler =
  observedSvelteRouteWithParams(patchUploadRoute);

export const DELETE: RequestHandler =
  observedSvelteRouteWithParams(deleteUploadRoute);
