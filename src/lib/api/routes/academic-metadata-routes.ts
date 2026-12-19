import { semesterSectionIndexSchema } from "@/features/catalog/lib/academic-section-list-response-schemas";
import { CATALOG_MAX_ID } from "@/features/catalog/lib/catalog-list-query";
import {
  getAcademicMetadata,
  getCachedCurrentSemester,
  getCatalogSnapshot,
  listSemesters,
} from "@/features/catalog/server/academic-metadata-read-model";
import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { getSemesterSectionIndex } from "@/features/catalog/server/semester-section-index";
import {
  badRequest,
  handleRouteError,
  notFound,
  parseInteger,
  parseRouteQuery,
} from "@/lib/api/helpers";
import { schemaJsonResponse } from "@/lib/api/responses";
import { resolvePublicCatalogLocale } from "@/lib/api/routes/request-locale";
import { semestersQuerySchema } from "@/lib/api/schemas/request-schemas";
import {
  catalogSnapshotResponseSchema,
  metadataResponseSchema,
  paginatedSemesterResponseSchema,
  semesterSchema,
} from "@/lib/api/schemas/response-schemas";
import {
  currentSemesterCacheHeaders,
  PUBLIC_CATALOG_HEADERS,
} from "@/lib/public-cache-control";
import { getCanonicalOrigin } from "@/lib/site-url";

export async function getCatalogSnapshotRoute(request: Request) {
  if (new URL(request.url).search) {
    return badRequest("The catalog snapshot takes no query parameters");
  }

  try {
    return schemaJsonResponse(catalogSnapshotResponseSchema, {
      snapshot: await getCatalogSnapshot(),
    });
  } catch (error) {
    return handleRouteError("Failed to fetch the catalog snapshot", error);
  }
}

export async function getMetadataRoute(request: Request) {
  const localeResolution = resolvePublicCatalogLocale(request);
  if (localeResolution instanceof Response) {
    return localeResolution;
  }
  const { cacheHeaders, locale } = localeResolution;

  try {
    const metadata = await cachedCatalogRuntimeData(
      "api:metadata",
      `api:metadata:${locale}`,
      getCanonicalOrigin(),
      () => getAcademicMetadata(locale),
      { cacheInKv: true },
    );

    return schemaJsonResponse(metadataResponseSchema, metadata, {
      headers: cacheHeaders,
    });
  } catch (error) {
    return handleRouteError("Failed to fetch metadata", error);
  }
}

export async function getSemestersRoute(request: Request) {
  try {
    const searchParams = new URL(request.url).searchParams;
    const parsed = parseRouteQuery(
      searchParams,
      semestersQuerySchema,
      "Invalid semester query",
      { logErrors: true },
    );
    if (parsed instanceof Response) {
      return parsed;
    }
    const { page, pageSize } = parsed.pagination;

    const origin = new URL(request.url).origin;
    const result = await cachedCatalogRuntimeData(
      "api:semesters",
      `api:semesters:${JSON.stringify({ page, pageSize })}`,
      origin,
      () => listSemesters({ page, pageSize }),
    );

    return schemaJsonResponse(paginatedSemesterResponseSchema, result, {
      headers: PUBLIC_CATALOG_HEADERS,
    });
  } catch (error) {
    return handleRouteError("Failed to fetch semesters", error);
  }
}

export async function getSemesterSectionIndexRoute(
  request: Request,
  jwId: string,
) {
  const semesterJwId = parseInteger(jwId);
  if (
    semesterJwId === null ||
    semesterJwId < 1 ||
    semesterJwId > CATALOG_MAX_ID
  ) {
    return badRequest("Invalid semester ID");
  }
  if (new URL(request.url).search) {
    return badRequest("The semester section index takes no query parameters");
  }

  try {
    const index = await getSemesterSectionIndex(semesterJwId);
    if (!index) return notFound("Semester not found");
    return schemaJsonResponse(semesterSectionIndexSchema, index, {
      headers: PUBLIC_CATALOG_HEADERS,
    });
  } catch (error) {
    return handleRouteError("Failed to fetch semester section index", error);
  }
}

export async function getCurrentSemesterRoute(referenceDate = new Date()) {
  try {
    const currentSemester = await getCachedCurrentSemester(referenceDate);

    if (!currentSemester) {
      return notFound("No current semester found");
    }

    return schemaJsonResponse(semesterSchema, currentSemester, {
      headers: currentSemesterCacheHeaders(referenceDate),
    });
  } catch (error) {
    return handleRouteError("Failed to fetch current semester", error);
  }
}
