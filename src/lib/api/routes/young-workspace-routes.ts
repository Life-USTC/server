import {
  InvalidCalendarRangeError,
  listPersonalCalendarPage,
} from "@/features/calendar/server/personal-calendar-page";
import { canonicalYoungOrganizationSourceId } from "@/features/young/lib/young-organization-filter";
import {
  listYoungNotifications,
  readYoungNotification,
} from "@/features/young/server/young-notification-service";
import {
  getYoungEventSubscription,
  getYoungOrganizerSubscription,
  listYoungEventSubscriptions,
  listYoungOrganizerSubscriptions,
  setYoungEventSubscription,
  setYoungOrganizerSubscription,
  YoungSubscriptionNotFoundError,
} from "@/features/young/server/young-subscription-service";
import {
  errorResponse,
  handleRouteError,
  jsonResponse,
  parseRouteJsonBody,
  parseRouteSearchParams,
} from "@/lib/api/helpers";
import {
  personalCalendarQuerySchema,
  youngEventSubscriptionRequestSchema,
  youngOrganizerSubscriptionRequestSchema,
  youngWorkspaceQuerySchema,
} from "@/lib/api/schemas/young-workspace-schemas";
import { requireAuth, requireExpectedViewer } from "@/lib/auth/api-auth";
import { readRoute } from "./read-route";
import { getRequestLocale } from "./request-locale";

const privateHeaders = { "Cache-Control": "private, no-store" };

const workspaceReaders = {
  events: listYoungEventSubscriptions,
  organizers: listYoungOrganizerSubscriptions,
  notifications: listYoungNotifications,
};

export async function getYoungWorkspaceRoute(
  request: Request,
  kind: "events" | "organizers" | "notifications",
) {
  const auth = await requireAuth(request, {
    bearerScope: {
      feature:
        kind === "notifications"
          ? "workspace.young-notification"
          : "workspace.young-subscription",
      action: "read",
    },
  });
  if (auth instanceof Response) return auth;
  return readRoute(
    parseRouteSearchParams(
      new URL(request.url).searchParams,
      youngWorkspaceQuerySchema,
      "Invalid query",
    ),
    "Unable to load Young workspace",
    async (query) =>
      jsonResponse(await workspaceReaders[kind](auth.userId, query)),
  );
}

async function getYoungSubscriptionState(
  request: Request,
  id: string,
  kind: "events" | "organizers",
) {
  const auth = await requireExpectedViewer(request, {
    bearerScope: { feature: "workspace.young-subscription", action: "read" },
  });
  return readRoute(auth, "Unable to load subscription", async ({ userId }) => {
    if (kind === "events") {
      return jsonResponse(await getYoungEventSubscription(userId, id));
    }
    const result = await getYoungOrganizerSubscription(userId, id);
    return canonicalYoungOrganizationSourceId(id)
      ? jsonResponse(result, {
          headers: { "X-Life-USTC-School-Organizer-Favorites": "1" },
        })
      : jsonResponse(result);
  });
}

export const getYoungSubscriptionStateRoute = (
  request: Request,
  youngId: string,
) => getYoungSubscriptionState(request, youngId, "events");

export const getYoungOrganizerStateRoute = (
  request: Request,
  organizerId: string,
) => getYoungSubscriptionState(request, organizerId, "organizers");

export async function putYoungSubscriptionRoute(
  request: Request,
  id: string,
  kind: "events" | "organizers",
) {
  const auth = await requireExpectedViewer(request, {
    bearerScope: { feature: "workspace.young-subscription", action: "write" },
    rateLimit: { action: "workspace.young-subscription:write" },
  });
  if (auth instanceof Response) return auth;
  if (!id.trim() || id.length > 200)
    return errorResponse("Invalid identifier", 400);
  try {
    if (kind === "events") {
      const body = await parseRouteJsonBody(
        request,
        youngEventSubscriptionRequestSchema,
        "Invalid subscription",
      );
      if (body instanceof Response) return body;
      const { subscribed, ...settings } = body;
      return jsonResponse(
        await setYoungEventSubscription(auth.userId, id, subscribed, settings),
        { headers: privateHeaders },
      );
    }
    const body = await parseRouteJsonBody(
      request,
      youngOrganizerSubscriptionRequestSchema,
      "Invalid subscription",
    );
    if (body instanceof Response) return body;
    return jsonResponse(
      await setYoungOrganizerSubscription(auth.userId, id, body.subscribed),
      { headers: privateHeaders },
    );
  } catch (error) {
    if (error instanceof YoungSubscriptionNotFoundError)
      return errorResponse(error.message, 404);
    return handleRouteError("Unable to update subscription", error);
  }
}

export async function postYoungNotificationReadRoute(
  request: Request,
  id: string,
) {
  const auth = await requireAuth(request, {
    bearerScope: { feature: "workspace.young-notification", action: "write" },
    rateLimit: { action: "workspace.young-notification:write" },
  });
  if (auth instanceof Response) return auth;
  try {
    const result = await readYoungNotification(auth.userId, id);
    return jsonResponse(
      result.success ? result : { error: "Notification not found" },
      {
        status: result.success ? 200 : 404,
        headers: privateHeaders,
      },
    );
  } catch (error) {
    return handleRouteError("Unable to read notification", error);
  }
}

export async function getPersonalCalendarRoute(request: Request) {
  const auth = await requireAuth(request, {
    bearerScope: { feature: "workspace.calendar", action: "read" },
  });
  if (auth instanceof Response) return auth;
  return readRoute(
    parseRouteSearchParams(
      new URL(request.url).searchParams,
      personalCalendarQuerySchema,
      "Invalid calendar query",
    ),
    (error) =>
      error instanceof InvalidCalendarRangeError
        ? errorResponse(error.message, 400)
        : handleRouteError("Unable to load calendar", error),
    async (query) =>
      jsonResponse(
        await listPersonalCalendarPage(auth.userId, {
          ...query,
          locale: getRequestLocale(request),
        }),
      ),
  );
}
