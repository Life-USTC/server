import { updateAdminUser } from "@/features/admin/server/admin-api-service";
import { ADMIN_USERS_PAGE_SIZE } from "@/features/admin/server/admin-constants";
import { listAdminUsers } from "@/features/admin/server/admin-user-read-model";
import {
  badRequest,
  buildPaginatedResponse,
  getRequestSearchParams,
  jsonResponse,
  notFound,
  parseResourceIdParam,
  parseRouteJsonBody,
  parseRouteQuery,
} from "@/lib/api/helpers";
import { withAdminApiRoute } from "@/lib/api/routes/admin-route-auth";
import { adminUsersQuerySchema } from "@/lib/api/schemas/admin-query-schemas";
import { adminUpdateUserRequestSchema } from "@/lib/api/schemas/request-admin-mutation-schemas";
import { logAdminSecurityEvent } from "@/lib/audit/security-events";
import { getAuditRequestMetadata } from "@/lib/audit/write-audit-log";

type IdParams = { id: string };

export async function getAdminUsersRoute(request: Request) {
  return withAdminApiRoute(
    request,
    "Failed to fetch users",
    async () => {
      const parsed = parseRouteQuery(
        getRequestSearchParams(request),
        adminUsersQuerySchema,
        "Invalid user query",
        {
          logErrors: true,
          pagination: {
            defaultPageSize: ADMIN_USERS_PAGE_SIZE,
            maxPageSize: 100,
          },
        },
      );
      if (parsed instanceof Response) return parsed;

      const result = await listAdminUsers(parsed);
      return jsonResponse(
        buildPaginatedResponse(
          result.users,
          parsed.pagination.page,
          parsed.pagination.pageSize,
          result.total,
        ),
      );
    },
    { allowSuspended: true },
  );
}

export async function patchAdminUserRoute(request: Request, params: IdParams) {
  return withAdminApiRoute(
    request,
    "Failed to update user",
    async (admin) => {
      const id = parseResourceIdParam(params, "user");
      if (id instanceof Response) return id;
      const parsedBody = await parseRouteJsonBody(
        request,
        adminUpdateUserRequestSchema,
        "Invalid update request",
      );
      if (parsedBody instanceof Response) return parsedBody;

      const result = await updateAdminUser(admin.userId, id, parsedBody, {
        channel: "rest",
        requestId: getAuditRequestMetadata(request).requestId,
      });
      if (!result.ok) {
        if (result.reason === "invalid_username")
          return badRequest("Invalid username");
        if (result.reason === "username_taken") {
          return badRequest("Username already taken");
        }
        if (result.reason === "cannot_demote_self") {
          logAdminSecurityEvent(request, "self_protection");
          return badRequest("Admins cannot remove their own admin role");
        }
        if (result.reason === "cannot_remove_last_admin") {
          logAdminSecurityEvent(request, "self_protection");
          return badRequest("At least one admin must remain");
        }
        return notFound("User not found");
      }

      return jsonResponse({ user: result.user });
    },
    { requireRecent: true },
  );
}
