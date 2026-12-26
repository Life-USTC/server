import {
  createCalendarEtag,
  getCachedUserCalendarExport,
  requestMatchesEtag,
} from "@/features/calendar/server/calendar-export-cache";
import { getUserCalendarRecord } from "@/features/calendar/server/calendar-export-data";
import { buildUserCalendarExport } from "@/features/calendar/server/calendar-export-service";
import {
  buildSectionCalendarExport,
  buildSectionsCalendarExport,
} from "@/features/calendar/server/calendar-section-export";
import { appendCalendarWatches } from "@/features/calendar/server/calendar-watch-export";
import { watchedCalendar } from "@/features/workspace/server/campus-watches";
import { handleRouteError, notFound } from "@/lib/api/helpers";
import {
  calendarNotModifiedResponse,
  calendarResponse,
} from "./calendar-route-utils";

export async function generateSectionsCalendarAction(sectionIds: number[]) {
  const calendar = await buildSectionsCalendarExport(sectionIds);

  if (!calendar) {
    return handleRouteError("No sections found", new Error("No sections"), 404);
  }

  return calendarResponse(
    calendar.text,
    calendar.filename,
    calendar.cacheControl,
  );
}

export async function generateSectionCalendarAction(sectionJwId: number) {
  const calendar = await buildSectionCalendarExport(sectionJwId);

  if (!calendar) {
    return notFound("Section not found");
  }

  return calendarResponse(
    calendar.text,
    calendar.filename,
    calendar.cacheControl,
  );
}

export async function generateUserCalendarAction(
  userId: string,
  request: Request,
  defer?: (promise: Promise<unknown>) => void,
) {
  const { calendar } = await getCachedUserCalendarExport(
    userId,
    async () => {
      const user = await getUserCalendarRecord(userId);
      if (!user) return null;
      return buildUserCalendarExport(user);
    },
    { defer },
  );
  if (!calendar) {
    return notFound("No calendar items found");
  }

  const text = appendCalendarWatches(
    calendar.text,
    await watchedCalendar(userId),
  );
  const etag =
    text === calendar.text ? calendar.etag : await createCalendarEtag(text);
  const etagHeaders = { ETag: etag };
  if (requestMatchesEtag(request, etag)) {
    return calendarNotModifiedResponse(calendar.cacheControl, etagHeaders);
  }

  return calendarResponse(
    text,
    calendar.filename,
    calendar.cacheControl,
    etagHeaders,
  );
}
