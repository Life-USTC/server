import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postUploadCompleteRoute } from "@/lib/api/routes/upload-session-routes";

/**
 * Complete upload.
 */
export const POST = observedSvelteRoute(postUploadCompleteRoute);
