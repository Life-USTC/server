import { getPublicPublicationObjectRoute } from "@/lib/api/routes/publication-public-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    getPublicPublicationObjectRoute(request, {
      kind: params.kind,
      sha256: params.sha256,
    }),
  )(request);

/**
 * Read a verified object linked to a public publication revision.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
