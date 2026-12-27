import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getUploadsRoute } from "@/lib/api/routes/upload-management-routes";
import { postUploadRoute } from "@/lib/api/routes/upload-session-routes";

export const GET = observedSvelteRoute(getUploadsRoute);
/**
 * Create a signed upload URL.
 */
export const POST = observedSvelteRoute(postUploadRoute);
