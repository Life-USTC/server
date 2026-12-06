import { putUploadObjectRoute } from "@/lib/api/routes/upload-object-put-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Write upload object.
 */
export const PUT: RequestHandler = ({ request }) =>
  observedApiRoute(putUploadObjectRoute)(request);
