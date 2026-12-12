import { getPublicPublicationRoute } from "@/lib/api/routes/publication-public-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => getPublicPublicationRoute(request, { id: params.id }))(
    request,
  );

/**
 * Get one public USTC news item or notice.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
