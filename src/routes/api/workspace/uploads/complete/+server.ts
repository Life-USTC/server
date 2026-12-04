import { postUploadCompleteRoute } from "@/lib/api/routes/upload-session-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Complete upload.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postUploadCompleteRoute),
);
