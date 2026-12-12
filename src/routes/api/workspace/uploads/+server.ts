import { getUploadsRoute } from "@/lib/api/routes/upload-management-routes";
import { postUploadRoute } from "@/lib/api/routes/upload-session-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List uploads.
 */
export const GET = svelteRequestHandler(observedApiRoute(getUploadsRoute));
/**
 * Create a signed upload URL.
 */
export const POST = svelteRequestHandler(observedApiRoute(postUploadRoute));
