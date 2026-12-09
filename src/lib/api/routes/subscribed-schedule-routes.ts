import { runCloudflareTraceSpan } from "@/lib/adapters/cloudflare-runtime";
import { handleRouteError, parseRouteSearchParams } from "@/lib/api/helpers";
import { schemaJsonResponse } from "@/lib/api/responses";
import { getRequestLocale } from "@/lib/api/routes/request-locale";
import { subscribedSchedulesQuerySchema } from "@/lib/api/schemas/request-schemas";
import { subscribedSchedulesResponseSchema } from "@/lib/api/schemas/schedule-response-schema-core";
import { requireAuth } from "@/lib/auth/api-auth";

export async function getMySubscribedSchedulesRoute(request: Request) {
  const auth = await runCloudflareTraceSpan(
    "workspace.schedules.auth",
    {},
    () =>
      requireAuth(request, {
        bearerScope: { feature: "workspace.schedule", action: "read" },
      }),
  );
  if (auth instanceof Response) return auth;
  const { userId } = auth;

  const parsedQuery = parseRouteSearchParams(
    new URL(request.url).searchParams,
    subscribedSchedulesQuerySchema,
    "Invalid subscribed schedules query",
    { logErrors: true },
  );
  if (parsedQuery instanceof Response) return parsedQuery;

  try {
    const { buildSubscribedScheduleEntryDto, listRestSubscribedSchedules } =
      await import(
        "@/features/subscriptions/server/subscription-schedule-exam-read-model"
      );
    const locale = parsedQuery.locale ?? getRequestLocale(request);
    const schedules = await runCloudflareTraceSpan(
      "workspace.schedules.read",
      {},
      async (span) => {
        const rows = await listRestSubscribedSchedules(userId, {
          dateFrom: parsedQuery.dateFrom,
          dateTo: parsedQuery.dateTo,
          limit: parsedQuery.limit ?? 150,
          weekday: parsedQuery.weekday,
          startMinuteFrom: parsedQuery.startMinuteFrom,
          startMinuteTo: parsedQuery.startMinuteTo,
        });
        if (span?.isTraced)
          span.setAttribute("workspace.schedules.count", rows.length);
        return rows;
      },
    );

    return schemaJsonResponse(subscribedSchedulesResponseSchema, {
      schedules: schedules.map((schedule) =>
        buildSubscribedScheduleEntryDto(schedule, locale),
      ),
    });
  } catch (error) {
    return handleRouteError("Failed to fetch subscribed schedules", error);
  }
}
