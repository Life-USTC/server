import { z } from "zod";
import {
  listNoticeKeywords,
  setNoticeKeyword,
} from "@/features/workspace/server/notice-keywords";
import {
  deleteWorkspaceReminder,
  listNotificationPreferences,
  listWorkspaceReminders,
  ReminderError,
  saveWorkspaceReminder,
  setNotificationPreference,
} from "@/features/workspace/server/reminder-settings";
import {
  getWeatherReminders,
  setWeatherReminders,
} from "@/features/workspace/server/weather-reminders";
import {
  handleRouteError,
  jsonResponse,
  parseRouteJsonBody,
  parseRouteSearchParams,
} from "@/lib/api/helpers";
import { prefersJsonVariant } from "@/lib/api/responses";
import { noticeKeywordInput } from "@/lib/api/schemas/notice-keywords";
import { integerStringRangeSchema } from "@/lib/api/schemas/request-schema-primitives";
import { dateTimeSchema } from "@/lib/api/schemas/response-schema-primitives";
import {
  createReminderInput,
  notificationPreferenceInput,
  reminderMediaType,
  updateReminderInput,
  weatherReminderSchema,
} from "@/lib/api/schemas/workspace-reminders";
import { youngWorkspaceQuerySchema } from "@/lib/api/schemas/young-workspace-schemas";
import { requireExpectedViewer } from "@/lib/auth/api-auth";

const headers = { "Cache-Control": "private, no-store" };
const positive = integerStringRangeSchema({
  minimum: 1,
  maximum: 2147483647,
  message: "Expected a positive integer",
});
const pageQuery = youngWorkspaceQuerySchema
  .pick({ page: true, pageSize: true })
  .strict();

function supportsCron(request: Request) {
  return (
    prefersJsonVariant(request, reminderMediaType) ||
    (["POST", "PUT"].includes(request.method) &&
      request.headers
        .get("Content-Type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() === reminderMediaType)
  );
}

async function result(action: () => Promise<unknown>, cron?: boolean) {
  try {
    return jsonResponse(await action(), {
      headers:
        cron === undefined
          ? headers
          : {
              ...headers,
              Vary: "Accept",
              "Content-Type": cron ? reminderMediaType : "application/json",
            },
    });
  } catch (error) {
    if (error instanceof ReminderError)
      return jsonResponse(
        { error: error.message },
        { status: error.status, headers },
      );
    return handleRouteError("Unable to process reminder settings", error);
  }
}

export async function noticeKeywordsRoute(request: Request) {
  const read = request.method === "GET";
  const auth = await requireExpectedViewer(request, {
    bearerScope: {
      feature: "workspace.notice-keyword",
      action: read ? "read" : "write",
    },
    ...(!read && {
      rateLimit: { action: "workspace.notice-keyword:write" as const },
    }),
  });
  if (auth instanceof Response) return auth;
  if (read) return result(() => listNoticeKeywords(auth.userId));
  const body = await parseRouteJsonBody(
    request,
    noticeKeywordInput,
    "Invalid notice keyword",
  );
  if (body instanceof Response) return body;
  return result(() => setNoticeKeyword(auth.userId, body));
}

export async function weatherRemindersRoute(request: Request) {
  const read = request.method === "GET";
  const auth = await requireExpectedViewer(request, {
    bearerScope: {
      feature: "workspace.notification-preference",
      action: read ? "read" : "write",
    },
  });
  if (auth instanceof Response) return auth;
  if (read) return result(() => getWeatherReminders(auth.userId));
  const body = await parseRouteJsonBody(
    request,
    weatherReminderSchema,
    "Invalid weather reminders",
  );
  if (body instanceof Response) return body;
  return result(() => setWeatherReminders(auth.userId, body));
}

export async function notificationPreferencesRoute(request: Request) {
  const read = request.method === "GET";
  const auth = await requireExpectedViewer(request, {
    bearerScope: {
      feature: "workspace.notification-preference",
      action: read ? "read" : "write",
    },
  });
  if (auth instanceof Response) return auth;
  if (read) return result(() => listNotificationPreferences(auth.userId));
  const body = await parseRouteJsonBody(
    request,
    notificationPreferenceInput.extend({
      legacyChangesSince: dateTimeSchema.optional(),
    }),
    "Invalid channel preferences",
  );
  if (body instanceof Response) return body;
  return result(() =>
    setNotificationPreference(auth.userId, body, body.legacyChangesSince),
  );
}

export async function workspaceRemindersRoute(request: Request) {
  const cron = supportsCron(request);
  const read = request.method === "GET";
  const auth = await requireExpectedViewer(request, {
    bearerScope: {
      feature: "workspace.reminder",
      action: read ? "read" : "write",
    },
  });
  if (auth instanceof Response) return auth;
  if (read) {
    const query = parseRouteSearchParams(
      new URL(request.url).searchParams,
      pageQuery,
      "Invalid reminder page",
    );
    if (query instanceof Response) return query;
    return result(() => listWorkspaceReminders(auth.userId, query, cron), cron);
  }
  const body = await parseRouteJsonBody(
    request,
    createReminderInput,
    "Invalid reminder",
  );
  if (body instanceof Response) return body;
  return result(() => saveWorkspaceReminder(auth.userId, body, cron), cron);
}

export async function workspaceReminderRoute(request: Request, rawId: string) {
  const cron = supportsCron(request);
  const auth = await requireExpectedViewer(request, {
    bearerScope: { feature: "workspace.reminder", action: "write" },
  });
  if (auth instanceof Response) return auth;
  const parsed = positive.safeParse(rawId);
  if (!parsed.success)
    return jsonResponse(
      { error: "Invalid reminder ID" },
      { status: 400, headers },
    );
  const id = Number(parsed.data);
  if (request.method === "DELETE") {
    const query = parseRouteSearchParams(
      new URL(request.url).searchParams,
      z.strictObject({ version: positive }),
      "Invalid reminder version",
    );
    if (query instanceof Response) return query;
    return result(() =>
      deleteWorkspaceReminder(auth.userId, id, Number(query.version), cron),
    );
  }
  const body = await parseRouteJsonBody(
    request,
    updateReminderInput,
    "Invalid reminder",
  );
  if (body instanceof Response) return body;
  return result(
    () => saveWorkspaceReminder(auth.userId, { ...body, id }, cron),
    cron,
  );
}
