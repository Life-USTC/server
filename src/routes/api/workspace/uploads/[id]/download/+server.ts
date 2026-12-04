import { getUploadDownloadRoute } from "@/lib/api/routes/upload-download-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Download upload.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => getUploadDownloadRoute(request, { id: params.id }))(
    request,
  );
