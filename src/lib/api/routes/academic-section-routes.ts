import { handleRouteError, parseRouteQuery } from "@/lib/api/helpers";
import { schemaJsonResponse } from "@/lib/api/responses";
import { getSectionDetailAction } from "@/lib/api/routes/academic-section-detail-action";
import { withParsedSectionJwId } from "@/lib/api/routes/academic-section-jw-route";
import { matchSectionCodesAction } from "@/lib/api/routes/academic-section-match-action";
import {
  parseSectionDetailRouteQuery,
  parseSectionMatchCodesRequest,
  parseSectionSchedulesRouteQuery,
} from "@/lib/api/routes/academic-section-route-request";
import {
  getSectionScheduleGroupsAction,
  getSectionSchedulesAction,
} from "@/lib/api/routes/academic-section-schedule-actions";
import {
  getRequestLocale,
  resolvePublicCatalogLocale,
} from "@/lib/api/routes/request-locale";
import { sectionsQuerySchema } from "@/lib/api/schemas/request-schemas";
import { paginatedSectionResponseSchema } from "@/lib/api/schemas/response-schemas";

export async function getSectionsRoute(request: Request) {
  const localeResolution = resolvePublicCatalogLocale(request);
  if (localeResolution instanceof Response) {
    return localeResolution;
  }

  const parsed = parseRouteQuery(
    new URL(request.url).searchParams,
    sectionsQuerySchema,
    "Invalid section query",
    { logErrors: true },
  );
  if (parsed instanceof Response) {
    return parsed;
  }

  const { query, pagination } = parsed;
  const {
    locale: _locale,
    page: _page,
    pageSize: _pageSize,
    ...filters
  } = query;
  try {
    const { listSectionSummaries } = await import(
      "@/features/catalog/server/course-section-queries"
    );
    const result = await listSectionSummaries({
      filters,
      pagination,
      locale: localeResolution.locale,
    });
    return schemaJsonResponse(paginatedSectionResponseSchema, result, {
      headers: localeResolution.cacheHeaders,
    });
  } catch (error) {
    return handleRouteError("Failed to fetch sections", error);
  }
}

export async function getSectionDetailRoute(
  request: Request,
  params: { jwId: string },
) {
  const localeResolution = resolvePublicCatalogLocale(request);
  if (localeResolution instanceof Response) {
    return localeResolution;
  }

  const parsedQuery = parseSectionDetailRouteQuery(request);
  if (parsedQuery instanceof Response) {
    return parsedQuery;
  }

  return withParsedSectionJwId(
    params,
    "Failed to fetch section",
    (parsedJwId) =>
      getSectionDetailAction(
        parsedJwId,
        localeResolution.locale,
        localeResolution.cacheHeaders,
        {
          includeExams: parsedQuery.includeExams,
          includeSchedules: parsedQuery.includeSchedules,
          includeTeacherDepartments: parsedQuery.includeTeacherDepartments,
        },
      ),
  );
}

export async function getSectionSchedulesRoute(
  request: Request,
  params: { jwId: string },
) {
  const localeResolution = resolvePublicCatalogLocale(request);
  if (localeResolution instanceof Response) {
    return localeResolution;
  }

  const parsedQuery = parseSectionSchedulesRouteQuery(request);
  if (parsedQuery instanceof Response) return parsedQuery;

  return withParsedSectionJwId(
    params,
    "Failed to fetch section schedules",
    (parsedJwId) =>
      getSectionSchedulesAction(
        parsedJwId,
        localeResolution.locale,
        localeResolution.cacheHeaders,
        {
          dateFrom: parsedQuery.dateFrom,
          dateTo: parsedQuery.dateTo,
          limit: parsedQuery.limit,
          page: parsedQuery.page,
          pageSize: parsedQuery.pageSize,
        },
      ),
  );
}

export async function getSectionScheduleGroupsRoute(
  request: Request,
  params: { jwId: string },
) {
  const localeResolution = resolvePublicCatalogLocale(request);
  if (localeResolution instanceof Response) {
    return localeResolution;
  }

  return withParsedSectionJwId(
    params,
    "Failed to fetch schedule groups",
    (parsedJwId) =>
      getSectionScheduleGroupsAction(
        parsedJwId,
        localeResolution.locale,
        localeResolution.cacheHeaders,
      ),
  );
}

export async function postSectionMatchCodesRoute(request: Request) {
  try {
    const parsed = await parseSectionMatchCodesRequest(request);
    if (parsed instanceof Response) {
      return parsed;
    }

    return await matchSectionCodesAction(
      parsed.codes,
      getRequestLocale(request),
      parsed.semesterId,
    );
  } catch (error) {
    return handleRouteError("Failed to match section codes", error);
  }
}
