import { getCommunityUserRoute } from "@/lib/api/routes/public-user-profile";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get one public community user.
 */
export const GET: RequestHandler = ({ request, params }) => {
  return observedApiRoute(() => getCommunityUserRoute(params.identifier))(
    request,
  );
};
