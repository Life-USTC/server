import {
  getYoungEventImageByPathResponse,
  getYoungEventPosterUrl,
  YoungEventImageOriginError,
  YoungEventImageStorageUnavailableError,
} from "@/features/young/server/young-event-image-service";
import {
  getYoungEvent,
  getYoungEventWithSource,
  getYoungOrganizer,
  listYoungEvents,
  listYoungOrganizers,
} from "@/features/young/server/young-event-service";
import {
  badRequest,
  handleRouteError,
  notFound,
  parseRouteInput,
  schemaJsonResponse,
} from "@/lib/api/helpers";
import {
  youngEventYoungIdPathParamsSchema,
  youngOrganizerIdPathParamsSchema,
} from "@/lib/api/schemas/request-path-schemas";
import {
  paginatedYoungEventResponseSchema,
  paginatedYoungOrganizerResponseSchema,
  youngEventDetailSchema,
  youngEventStructuredDetailSchema,
  youngEventsQuerySchema,
  youngOrganizerSummarySchema,
  youngOrganizersQuerySchema,
} from "@/lib/api/schemas/young-event-schemas";
import { PUBLIC_CATALOG_HEADERS } from "@/lib/public-cache-control";

import { readPage, readRoute } from "./read-route";
import { imageOriginFailure, storageUnavailable } from "./read-route-media";

function catalogJson(
  schema: Parameters<typeof schemaJsonResponse>[0],
  payload: unknown,
) {
  return schemaJsonResponse(schema, payload, {
    headers: PUBLIC_CATALOG_HEADERS,
  });
}

export async function getYoungEventsRoute(request: Request) {
  return readPage(
    new URL(request.url).searchParams,
    youngEventsQuerySchema,
    {
      invalid: "Invalid young events query",
      failed: (error) =>
        error instanceof RangeError
          ? badRequest(error.message)
          : handleRouteError("Failed to fetch young events", error),
    },
    async ({ query, pagination }) => {
      const result = await listYoungEvents({
        active: query.active,
        category: query.category,
        module: query.module,
        activityLevel: query.activityLevel,
        search: query.search,
        organizerId: query.organizerId,
        organizationId: query.organizationId,
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
        timeBasis: query.timeBasis,
        dateUnknown: query.dateUnknown,
        page: pagination.page,
        pageSize: pagination.pageSize,
      });
      const { unknownDateCount, source, ...page } = result;
      return catalogJson(paginatedYoungEventResponseSchema, {
        ...page,
        meta: { unknownDateCount, source },
      });
    },
  );
}

export async function getYoungOrganizersRoute(request: Request) {
  return readPage(
    new URL(request.url).searchParams,
    youngOrganizersQuerySchema,
    {
      invalid: "Invalid young organizers query",
      failed: "Failed to fetch young organizers",
    },
    async ({ query, pagination }) =>
      catalogJson(
        paginatedYoungOrganizerResponseSchema,
        await listYoungOrganizers({
          search: query.search,
          scope: query.scope,
          page: pagination.page,
          pageSize: pagination.pageSize,
        }),
      ),
  );
}

export async function getYoungOrganizerDetailRoute(
  _request: Request,
  params: { organizerId: string },
) {
  return readRoute(
    parseRouteInput(
      params,
      youngOrganizerIdPathParamsSchema,
      "Invalid young organizer ID",
    ),
    "Failed to fetch young organizer",
    async ({ organizerId }) => {
      const organizer = await getYoungOrganizer(organizerId);
      return organizer
        ? catalogJson(youngOrganizerSummarySchema, organizer)
        : notFound("Young organizer not found");
    },
  );
}

export async function getYoungEventDetailRoute(
  _request: Request,
  params: { youngId: string },
  projection?: "structured",
) {
  try {
    const event =
      projection === "structured"
        ? await getYoungEvent(params.youngId, "page")
        : await getYoungEventWithSource(params.youngId, "rest");
    if (event == null) {
      return notFound("Young event not found");
    }
    if (projection === "structured") {
      return catalogJson(youngEventStructuredDetailSchema, event);
    }
    return schemaJsonResponse(youngEventDetailSchema, event, {
      headers: {
        ...PUBLIC_CATALOG_HEADERS,
        // RFC 9745 structured-field date for 2026-12-09 in Asia/Shanghai.
        Deprecation: "@1796745600",
        Link: `</api/catalog/young-events/by-id/${encodeURIComponent(params.youngId)}>; rel="successor-version"`,
      },
    });
  } catch (error) {
    return handleRouteError("Failed to fetch young event", error);
  }
}

/** Serve immutable image representations through the local R2-backed proxy. */
export async function getYoungEventImageByPathRoute(
  request: Request,
  params: { path: string },
  options: { defer?: (promise: Promise<unknown>) => void } = {},
) {
  try {
    const result = await getYoungEventImageByPathResponse({
      request,
      imagePath: params.path,
      defer: options.defer,
    });
    if (!result) {
      const response = notFound("Young event image not found");
      response.headers.set("Cache-Control", "public, max-age=300");
      return response;
    }
    return result;
  } catch (error) {
    if (error instanceof YoungEventImageStorageUnavailableError) {
      return storageUnavailable("Young event image storage unavailable", error);
    }
    if (error instanceof YoungEventImageOriginError) {
      return imageOriginFailure(
        "Failed to fetch young event image from origin",
        "young.image.origin-failure",
        error,
        "public, max-age=60",
      );
    }
    return handleRouteError("Failed to fetch young event image", error);
  }
}

export async function getYoungEventImageRoute(
  _request: Request,
  params: { youngId: string },
) {
  const parsed = parseRouteInput(
    params,
    youngEventYoungIdPathParamsSchema,
    "Invalid young event ID",
  );
  if (parsed instanceof Response) return parsed;
  try {
    const imageUrl = await getYoungEventPosterUrl(parsed.youngId);
    const response = imageUrl
      ? new Response(null, { status: 302, headers: { Location: imageUrl } })
      : notFound("Young event image not found");
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Cloudflare-CDN-Cache-Control", "no-store");
    return response;
  } catch (error) {
    return handleRouteError("Failed to resolve young event image", error);
  }
}
