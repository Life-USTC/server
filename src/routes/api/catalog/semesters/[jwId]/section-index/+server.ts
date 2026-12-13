import { getSemesterSectionIndexRoute } from "@/lib/api/routes/academic-metadata-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => getSemesterSectionIndexRoute(request, params.jwId))(
    request,
  );
