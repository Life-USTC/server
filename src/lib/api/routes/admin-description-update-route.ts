import { moderateDescription } from "@/features/admin/server/admin-api-service";
import {
  badRequest,
  jsonResponse,
  notFound,
  parseResourceIdParam,
  parseRouteJsonBody,
} from "@/lib/api/helpers";
import { withAdminApiRoute } from "@/lib/api/routes/admin-route-auth";
import { adminModerateDescriptionRequestSchema } from "@/lib/api/schemas/request-admin-mutation-schemas";
import { getAuditRequestMetadata } from "@/lib/audit/write-audit-log";

type IdParams = { id: string };

export async function patchAdminDescriptionRoute(
  request: Request,
  params: IdParams,
) {
  return withAdminApiRoute(
    request,
    "Failed to update description",
    async (admin) => {
      const id = parseResourceIdParam(params, "description");
      if (id instanceof Response) return id;
      const parsedBody = await parseRouteJsonBody(
        request,
        adminModerateDescriptionRequestSchema,
        "Invalid description moderation request",
      );
      if (parsedBody instanceof Response) return parsedBody;

      const result = await moderateDescription(
        admin.userId,
        id,
        { content: parsedBody.content },
        {
          channel: "rest",
          requestId: getAuditRequestMetadata(request).requestId,
        },
      );
      if (!result.ok && result.reason === "invalid_content") {
        return badRequest("Invalid description moderation request");
      }
      if (!result.ok) return notFound();

      return jsonResponse({ description: result.description });
    },
  );
}
