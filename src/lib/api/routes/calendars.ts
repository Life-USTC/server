import {
  createCalendarEtag,
  getCachedUserCalendarExport,
  requestMatchesEtag,
} from "@/features/calendar/server/calendar-export-cache";
import { getUserCalendarRecord } from "@/features/calendar/server/calendar-export-data";
import { buildUserCalendarExport } from "@/features/calendar/server/calendar-export-service";
import { authorizeUserCalendarFeed } from "@/features/calendar/server/calendar-feed-access";
import {
  buildSectionCalendarExport,
  buildSectionsCalendarExport,
  type SectionCalendarExport,
} from "@/features/calendar/server/calendar-section-export";
import { appendCalendarWatches } from "@/features/calendar/server/calendar-watch-export";
import { watchedCalendar } from "@/features/workspace/server/campus-watches";
import {
  forbidden,
  gone,
  handleRouteError,
  notFound,
  parseRouteInput,
  unauthorized,
} from "@/lib/api/helpers";
import { userCalendarPathParamsSchema } from "@/lib/api/schemas/request-path-schemas";
import { resolveSessionUserId } from "@/lib/auth/api-auth";
import { parseAcademicRouteId } from "./academic-route-helpers";
import {
  canonicalSectionsCalendarUrl,
  parseSectionsCalendarIds,
} from "./calendar-route-request";
import { readRoute } from "./read-route";

function calendarResponse(
  { cacheControl, filename, text }: SectionCalendarExport,
  etag?: string,
) {
  const headers = new Headers({
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": cacheControl,
  });
  if (etag !== undefined) headers.set("ETag", etag);
  return new Response(text, { headers });
}

export function getSectionsCalendarRoute(request: Request) {
  return readRoute(request, "Failed to generate calendar", async (request) => {
    const url = new URL(request.url);
    const ids = parseSectionsCalendarIds(url.searchParams);
    if (ids instanceof Response) return ids;
    const canonical = canonicalSectionsCalendarUrl(url, ids);
    if (canonical) return Response.redirect(canonical, 308);

    const calendar = await buildSectionsCalendarExport(ids);
    return calendar
      ? calendarResponse(calendar)
      : handleRouteError("No sections found", new Error("No sections"), 404);
  });
}

export function getSectionCalendarRoute(params: { jwId: string }) {
  return readRoute(params, "Failed to generate calendar", async ({ jwId }) => {
    const id = parseAcademicRouteId(jwId, "section JW ID");
    if (id instanceof Response) return id;
    const calendar = await buildSectionCalendarExport(id);
    return calendar
      ? calendarResponse(calendar)
      : notFound("Section not found");
  });
}

export function getUserCalendarRoute(
  request: Request,
  params: { userId: string },
  options: { defer?: (promise: Promise<unknown>) => void } = {},
) {
  return readRoute(
    request,
    "Failed to generate user calendar",
    async (request) => {
      const parsed = parseRouteInput(
        params,
        userCalendarPathParamsSchema,
        "Invalid user ID",
      );
      if (parsed instanceof Response) return parsed;
      const decision = await authorizeUserCalendarFeed({
        queryToken: new URL(request.url).searchParams.get("token"),
        rawUserId: parsed.userId,
        resolveViewerUserId: () => resolveSessionUserId(request),
      });
      if (!decision.ok) {
        switch (decision.reason) {
          case "token_revoked":
            return gone("Calendar feed token revoked");
          case "unauthenticated":
            return unauthorized();
          case "forbidden":
            return forbidden("You can only access your own calendar");
          case "not_found":
            return notFound("User not found");
        }
      }

      const { userId } = decision;
      const { calendar } = await getCachedUserCalendarExport(
        userId,
        async () => {
          const user = await getUserCalendarRecord(userId);
          return user ? buildUserCalendarExport(user) : null;
        },
        { defer: options.defer },
      );
      if (!calendar) return notFound("No calendar items found");

      const text = appendCalendarWatches(
        calendar.text,
        await watchedCalendar(userId),
      );
      const etag =
        text === calendar.text ? calendar.etag : await createCalendarEtag(text);
      return requestMatchesEtag(request, etag)
        ? new Response(null, {
            status: 304,
            headers: { ETag: etag, "Cache-Control": calendar.cacheControl },
          })
        : calendarResponse({ ...calendar, text }, etag);
    },
  );
}
