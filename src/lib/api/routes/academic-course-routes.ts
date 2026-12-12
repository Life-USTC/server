import { handleRouteError, notFound, parseRouteQuery } from "@/lib/api/helpers";
import { schemaJsonResponse } from "@/lib/api/responses";
import { parseJwIdRouteParam } from "@/lib/api/routes/academic-route-helpers";
import { resolvePublicCatalogLocale } from "@/lib/api/routes/request-locale";
import { coursesQuerySchema } from "@/lib/api/schemas/request-schemas";
import {
  courseDetailSchema,
  paginatedCourseResponseSchema,
} from "@/lib/api/schemas/response-schemas";

export async function getCoursesRoute(request: Request) {
  const localeResolution = resolvePublicCatalogLocale(request);
  if (localeResolution instanceof Response) {
    return localeResolution;
  }

  const searchParams = new URL(request.url).searchParams;
  const parsed = parseRouteQuery(
    searchParams,
    coursesQuerySchema,
    "Invalid course query",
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
  const { cacheHeaders, locale } = localeResolution;

  try {
    const { listCourseSummaries } = await import(
      "@/features/catalog/server/course-section-queries"
    );
    const result = await listCourseSummaries({
      filters,
      locale,
      pagination,
    });
    return schemaJsonResponse(paginatedCourseResponseSchema, result, {
      headers: cacheHeaders,
    });
  } catch (error) {
    return handleRouteError("Failed to fetch courses", error);
  }
}

export async function getCourseDetailRoute(
  request: Request,
  params: { jwId: string },
) {
  try {
    const parsedJwId = parseJwIdRouteParam(params, "course ID");
    if (parsedJwId instanceof Response) return parsedJwId;

    const localeResolution = resolvePublicCatalogLocale(request);
    if (localeResolution instanceof Response) {
      return localeResolution;
    }

    const { findCourseDetailByJwId } = await import(
      "@/features/catalog/server/course-section-queries"
    );
    const course = await findCourseDetailByJwId(
      parsedJwId,
      localeResolution.locale,
    );

    if (!course) {
      return notFound("Course not found");
    }

    return schemaJsonResponse(courseDetailSchema, course, {
      headers: localeResolution.cacheHeaders,
    });
  } catch (error) {
    return handleRouteError("Failed to fetch course", error);
  }
}
