import {
  listWorkspaceNotifications,
  readWorkspaceNotification,
} from "@/features/workspace/server/workspace-notification-service";
import {
  handleRouteError,
  jsonResponse,
  parseRouteSearchParams,
} from "@/lib/api/helpers";
import { workspaceNotificationsQuery } from "@/lib/api/schemas/workspace-notifications";
import { requireAuth } from "@/lib/auth/api-auth";

const headers = { "Cache-Control": "private, no-store" };

export async function getWorkspaceNotificationsRoute(request: Request) {
  const auth = await requireAuth(request, {
    bearerScope: { feature: "workspace.notification", action: "read" },
  });
  if (auth instanceof Response) return auth;
  const query = parseRouteSearchParams(
    new URL(request.url).searchParams,
    workspaceNotificationsQuery,
    "Invalid query",
  );
  if (query instanceof Response) return query;
  try {
    return jsonResponse(await listWorkspaceNotifications(auth.userId, query), {
      headers,
    });
  } catch (error) {
    return handleRouteError("Unable to load notifications", error);
  }
}

export async function postWorkspaceNotificationReadRoute(
  request: Request,
  id: string,
) {
  const auth = await requireAuth(request, {
    bearerScope: { feature: "workspace.notification", action: "write" },
    rateLimit: { action: "workspace.notification:write" },
  });
  if (auth instanceof Response) return auth;
  try {
    const result = await readWorkspaceNotification(auth.userId, id);
    return jsonResponse(
      result.success ? result : { error: "Notification not found" },
      { status: result.success ? 200 : 404, headers },
    );
  } catch (error) {
    return handleRouteError("Unable to mark notification read", error);
  }
}
