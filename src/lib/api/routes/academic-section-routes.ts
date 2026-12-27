import {
  handleRouteError,
  notFound,
  parseRouteSearchParams,
  schemaJsonResponse,
} from "@/lib/api/helpers";
import { paginatedSectionResponseSchema } from "@/lib/api/schemas/academic-paginated-response-schemas";
import { sectionDetailSchema } from "@/lib/api/schemas/academic-section-detail-response-schemas";
import {
  sectionDetailQuerySchema,
  sectionSchedulesQuerySchema,
  sectionsQuerySchema,
} from "@/lib/api/schemas/catalog-query-schemas";
import { matchSectionCodesResponseSchema } from "@/lib/api/schemas/misc-response-schema-core";
import {
  paginatedSectionSchedulesResponseSchema,
  scheduleGroupsResponseSchema,
  sectionSchedulesResponseSchema,
} from "@/lib/api/schemas/schedule-response-schema-core";
import { academicListRoute } from "./academic-read-route";
import { parseAcademicRouteId } from "./academic-route-helpers";
import { parseSectionMatchCodesRequest } from "./academic-section-route-request";
import { getRequestLocale, resolvePublicCatalogLocale } from "./request-locale";

type SectionParams = { jwId: string };

export const getSectionsRoute = academicListRoute({
  subject: "section",
  querySchema: sectionsQuerySchema,
  responseSchema: paginatedSectionResponseSchema,
  read: async (query) => {
    const { listSectionSummaries } = await import(
      "@/features/catalog/server/section-summary-read-model"
    );
    return listSectionSummaries(query);
  },
});

async function withSectionId(
  params: SectionParams,
  errorMessage: string,
  read: (jwId: number) => Promise<Response>,
) {
  try {
    const jwId = parseAcademicRouteId(params.jwId, "section ID");
    return jwId instanceof Response ? jwId : await read(jwId);
  } catch (error) {
    return handleRouteError(errorMessage, error);
  }
}

export async function getSectionDetailRoute(
  request: Request,
  params: SectionParams,
) {
  const { searchParams } = new URL(request.url);
  const localeResolution = resolvePublicCatalogLocale(searchParams);
  if (localeResolution instanceof Response) return localeResolution;

  const query = parseRouteSearchParams(
    searchParams,
    sectionDetailQuerySchema,
    "Invalid section detail query",
    { logErrors: true },
  );
  if (query instanceof Response) return query;
  const { locale, cacheHeaders } = localeResolution;

  return withSectionId(params, "Failed to fetch section", async (jwId) => {
    const { findSectionDetailByJwId } = await import(
      "@/features/catalog/server/course-section-read-queries"
    );
    const { locale: _locale, ...options } = query;
    const section = await findSectionDetailByJwId(jwId, locale, options);
    return section
      ? schemaJsonResponse(sectionDetailSchema, section, {
          headers: cacheHeaders,
        })
      : notFound("Section not found");
  });
}

export async function getSectionSchedulesRoute(
  request: Request,
  params: SectionParams,
) {
  const { searchParams } = new URL(request.url);
  const localeResolution = resolvePublicCatalogLocale(searchParams);
  if (localeResolution instanceof Response) return localeResolution;

  const query = parseRouteSearchParams(
    searchParams,
    sectionSchedulesQuerySchema,
    "Invalid section schedule query",
    { logErrors: true },
  );
  if (query instanceof Response) return query;
  const { locale, cacheHeaders } = localeResolution;

  return withSectionId(
    params,
    "Failed to fetch section schedules",
    async (jwId) => {
      const { getSectionSchedulesByJwId } = await import(
        "@/features/catalog/server/schedule-read-model"
      );
      const { dateFrom, dateTo, limit, page, pageSize } = query;
      const result = await getSectionSchedulesByJwId({
        sectionJwId: jwId,
        locale,
        dateFrom,
        dateTo,
        limit,
        ...(page !== undefined || pageSize !== undefined
          ? { pagination: { page: page ?? 1, pageSize: pageSize ?? 20 } }
          : {}),
      });

      if (!result.found) return notFound("Section not found");
      return result.pagination
        ? schemaJsonResponse(
            paginatedSectionSchedulesResponseSchema,
            { data: result.schedules, pagination: result.pagination },
            { headers: cacheHeaders },
          )
        : schemaJsonResponse(sectionSchedulesResponseSchema, result.schedules, {
            headers: cacheHeaders,
          });
    },
  );
}

export async function getSectionScheduleGroupsRoute(
  request: Request,
  params: SectionParams,
) {
  const localeResolution = resolvePublicCatalogLocale(request);
  if (localeResolution instanceof Response) return localeResolution;
  const { locale, cacheHeaders } = localeResolution;

  return withSectionId(
    params,
    "Failed to fetch schedule groups",
    async (jwId) => {
      const { getSectionScheduleGroupsByJwId } = await import(
        "@/features/catalog/server/schedule-read-model"
      );
      const result = await getSectionScheduleGroupsByJwId({
        sectionJwId: jwId,
        locale,
      });
      return result.found
        ? schemaJsonResponse(
            scheduleGroupsResponseSchema,
            result.scheduleGroups,
            {
              headers: cacheHeaders,
            },
          )
        : notFound("Section not found");
    },
  );
}

export async function postSectionMatchCodesRoute(request: Request) {
  try {
    const parsed = await parseSectionMatchCodesRequest(request);
    if (parsed instanceof Response) return parsed;

    const { findSectionCodeMatches } = await import(
      "@/features/catalog/server/section-code-match-query"
    );
    const matches = await findSectionCodeMatches(
      parsed.codes,
      getRequestLocale(request),
      parsed.semesterId,
    );

    if (!matches) {
      return handleRouteError(
        "No semester found",
        new Error("No semester"),
        404,
      );
    }
    return schemaJsonResponse(matchSectionCodesResponseSchema, matches);
  } catch (error) {
    return handleRouteError("Failed to match section codes", error);
  }
}
