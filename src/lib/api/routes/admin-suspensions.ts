import {
  createAdminSuspension,
  liftAdminSuspension,
  listAdminSuspensions,
} from "@/features/admin/server/admin-api-service";
import {
  badRequest,
  createdJsonResponse,
  jsonResponse,
  notFound,
  parseResourceIdParam,
  parseRouteJsonBody,
  suspensionForbidden,
  unauthorized,
} from "@/lib/api/helpers";
import { withAdminApiRoute } from "@/lib/api/routes/admin-route-auth";
import { adminCreateSuspensionRequestSchema } from "@/lib/api/schemas/request-admin-mutation-schemas";
import { logAdminSecurityEvent } from "@/lib/audit/security-events";
import { getAuditRequestMetadata } from "@/lib/audit/write-audit-log";

type IdParams = { id: string };

export async function getAdminSuspensionsRoute(request: Request) {
  return withAdminApiRoute(
    request,
    "Failed to fetch suspensions",
    async () => {
      const suspensions = await listAdminSuspensions();
      return jsonResponse({ data: suspensions });
    },
    { allowSuspended: true },
  );
}

export async function postAdminSuspensionRoute(request: Request) {
  return withAdminApiRoute(
    request,
    "Failed to suspend user",
    async (admin) => {
      const parsedBody = await parseRouteJsonBody(
        request,
        adminCreateSuspensionRequestSchema,
        "Invalid suspension request",
      );
      if (parsedBody instanceof Response) return parsedBody;

      const result = await createAdminSuspension(admin.userId, parsedBody, {
        channel: "rest",
        requestId: getAuditRequestMetadata(request).requestId,
      });
      if (!result.ok) {
        if (result.reason === "invalid_expires_at") {
          return badRequest("Invalid expiresAt");
        }
        if (result.reason === "cannot_suspend_self") {
          logAdminSecurityEvent(request, "self_protection");
          return badRequest("Admins cannot suspend themselves");
        }
        if (result.reason === "not_admin") return unauthorized();
        if (result.reason === "suspended")
          return suspensionForbidden(result.actorReason);
        return notFound("User not found");
      }

      return createdJsonResponse(
        { suspension: result.suspension },
        `/api/admin/suspensions/${encodeURIComponent(result.suspension.id)}`,
      );
    },
    { requireRecent: true },
  );
}

export async function patchAdminSuspensionRoute(
  request: Request,
  params: IdParams,
) {
  return withAdminApiRoute(
    request,
    "Failed to lift suspension",
    async (admin) => {
      const id = parseResourceIdParam(params, "suspension");
      if (id instanceof Response) return id;

      const result = await liftAdminSuspension(admin.userId, id, {
        channel: "rest",
        requestId: getAuditRequestMetadata(request).requestId,
      });
      if (!result.ok) {
        if (result.reason === "not_admin") return unauthorized();
        if (result.reason === "suspended")
          return suspensionForbidden(result.actorReason);
        return notFound();
      }

      return jsonResponse({ suspension: result.suspension });
    },
    { requireRecent: true },
  );
}
