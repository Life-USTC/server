import {
  MAX_MULTI_SECTION_CALENDAR_IDS,
  normalizeSectionCalendarIds,
} from "@/features/calendar/server/calendar-section-ids";
import {
  badRequest,
  parseInteger,
  parseRouteSearchParams,
} from "@/lib/api/helpers";
import { sectionsCalendarQuerySchema } from "@/lib/api/schemas/content-query-schemas";

export function parseSectionsCalendarIds(searchParams: URLSearchParams) {
  const parsedQuery = parseRouteSearchParams(
    searchParams,
    sectionsCalendarQuerySchema,
    "sectionIds parameter is required",
    { logErrors: true },
  );
  if (parsedQuery instanceof Response) {
    return parsedQuery;
  }

  const rawSectionIds = parsedQuery.sectionIds.split(",");
  const parsedSectionIds: number[] = [];
  for (const value of rawSectionIds) {
    const sectionId = parseInteger(value);
    if (sectionId === null || sectionId <= 0) {
      return badRequest("Invalid sectionIds parameter");
    }
    parsedSectionIds.push(sectionId);
  }

  const sectionIds = normalizeSectionCalendarIds(parsedSectionIds);
  if (!sectionIds) {
    return badRequest(
      `sectionIds must contain at most ${MAX_MULTI_SECTION_CALENDAR_IDS} unique IDs`,
    );
  }

  return sectionIds;
}

export function canonicalSectionsCalendarUrl(
  url: URL,
  sectionIds: readonly number[],
) {
  const canonicalIds = sectionIds.join(",");
  if (
    url.searchParams.size === 1 &&
    url.searchParams.get("sectionIds") === canonicalIds
  ) {
    return null;
  }

  url.search = "";
  url.searchParams.set("sectionIds", canonicalIds);
  return url;
}
