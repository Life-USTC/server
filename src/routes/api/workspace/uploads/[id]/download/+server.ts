import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getUploadDownloadRoute } from "@/lib/api/routes/upload-download-route";
import type { RequestHandler } from "./$types";

/**
 * Download upload.
 */
export const GET: RequestHandler = observedSvelteRouteWithParams(
  getUploadDownloadRoute,
);
