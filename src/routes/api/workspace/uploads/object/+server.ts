import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { putUploadObjectRoute } from "@/lib/api/routes/upload-object-put-route";
import type { RequestHandler } from "./$types";

/**
 * Write upload object.
 */
export const PUT: RequestHandler = observedSvelteRoute(putUploadObjectRoute);
