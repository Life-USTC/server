import {
  listQQDeliveries,
  listWorkspaceNotifications,
  personalInboxAccess,
  readWorkspaceNotification,
} from "@/features/workspace/server/workspace-notification-service";
import {
  handleRouteError,
  jsonResponse,
  parseRouteSearchParams,
} from "@/lib/api/helpers";
import { prefersJsonVariant } from "@/lib/api/responses";
import { dateTimeSchema } from "@/lib/api/schemas/response-schema-primitives";
import { workspaceNotificationsQuery } from "@/lib/api/schemas/workspace-notifications";
import {
  type NotificationCategory,
  notificationCategories,
} from "@/lib/api/schemas/workspace-reminders";
import { youngWorkspaceQuerySchema } from "@/lib/api/schemas/young-workspace-schemas";
import { type ApiPrincipal, requireExpectedViewer } from "@/lib/auth/api-auth";
import type { RestFeature } from "@/lib/oauth/constants";
import { hasRequiredFeatureScope } from "@/lib/oauth/scope-registry";

const weatherType = "application/vnd.life-ustc.qq-notifications+json";

const sources = {
  class: "workspace.schedule",
  exam: "workspace.exam",
  homework: "workspace.homework",
  todo: "workspace.todo",
  young: "workspace.young-notification",
} as const satisfies Partial<Record<NotificationCategory, RestFeature>>;

function canRead(auth: ApiPrincipal, feature: RestFeature) {
  return (
    auth.kind === "session" ||
    hasRequiredFeatureScope(auth.scopes, { feature, action: "read" })
  );
}

export async function getQQDeliveriesRoute(request: Request) {
  const auth = await requireExpectedViewer(request, {
    bearerScope: { feature: "workspace.notification", action: "read" },
    alternativeReadFeatures: Object.values(sources),
  });
  if (auth instanceof Response) return auth;
  const input = parseRouteSearchParams(
    new URL(request.url).searchParams,
    youngWorkspaceQuerySchema
      .pick({ page: true, pageSize: true })
      .extend({ legacyChangesSince: dateTimeSchema.optional() })
      .strict(),
    "Invalid delivery page",
  );
  if (input instanceof Response) return input;
  const unified = canRead(auth, "workspace.notification");
  const weather = prefersJsonVariant(request, weatherType);
  const categories = notificationCategories.filter((category) => {
    if (category === "changes") return unified;
    if (category === "recurring")
      return unified && canRead(auth, "workspace.reminder");
    return unified || canRead(auth, sources[category]);
  });
  try {
    const feed = await listQQDeliveries(auth.userId, input, {
      categories,
      weather: unified && weather,
      legacyChangesSince: unified ? input.legacyChangesSince : undefined,
      preferences: canRead(auth, "workspace.notification-preference"),
    });
    return jsonResponse(feed, {
      headers: {
        ...headers,
        Vary: "Accept",
        "Content-Type": weather ? weatherType : "application/json",
      },
    });
  } catch (error) {
    return handleRouteError("Unable to load QQ deliveries", error);
  }
}

const headers = { "Cache-Control": "private, no-store" };

export async function getWorkspaceNotificationsRoute(request: Request) {
  const auth = await requireExpectedViewer(request, {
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
    return jsonResponse(
      await listWorkspaceNotifications(auth.userId, {
        ...query,
        ...personalInboxAccess(auth),
      }),
      {
        headers,
      },
    );
  } catch (error) {
    return handleRouteError("Unable to load notifications", error);
  }
}

export async function postWorkspaceNotificationReadRoute(
  request: Request,
  id: string,
) {
  const auth = await requireExpectedViewer(request, {
    bearerScope: { feature: "workspace.notification", action: "write" },
    rateLimit: { action: "workspace.notification:write" },
  });
  if (auth instanceof Response) return auth;
  try {
    const result = await readWorkspaceNotification(
      auth.userId,
      id,
      personalInboxAccess(auth),
    );
    return jsonResponse(
      result.success ? result : { error: "Notification not found" },
      { status: result.success ? 200 : 404, headers },
    );
  } catch (error) {
    return handleRouteError("Unable to mark notification read", error);
  }
}
