import { selectNextBusDeparture } from "@/features/bus/lib/bus-next-departures";
import { DEFAULT_LOCALE } from "@/i18n/config";
import {
  badRequest,
  handleRouteError,
  jsonResponse,
  notFound,
  parseRouteSearchParams,
} from "@/lib/api/helpers";
import {
  parseBusPreferenceBody,
  parseBusRouteQuery,
} from "@/lib/api/routes/bus-route-request";
import { getRequestLocale } from "@/lib/api/routes/request-locale";
import {
  busNextDeparturesResponseSchema,
  busQueryResponseSchema,
  busRouteSearchResponseSchema,
} from "@/lib/api/schemas/bus-response-schemas";
import {
  busNextDeparturesQuerySchema,
  busRouteSearchQuerySchema,
} from "@/lib/api/schemas/misc-query-schemas";
import {
  requireExpectedViewer,
  resolveSessionUserId,
} from "@/lib/auth/api-auth";
import {
  PRIVATE_LOCALE_CATALOG_HEADERS,
  PUBLIC_BUS_CACHE_HEADERS,
  TIME_SENSITIVE_PRIVATE_HEADERS,
} from "@/lib/public-cache-control";

export const getBusRoute = (request: Request) => timetable(request, false);
export const getBusCalendarRoute = (request: Request) =>
  timetable(request, true);

async function timetable(request: Request, calendar: boolean) {
  const parsedQuery = parseBusRouteQuery(request);
  if (parsedQuery instanceof Response) {
    return parsedQuery;
  }

  const locale = getRequestLocale(request);
  const userId = await resolveSessionUserId(request);

  try {
    const { getBusTimetableData } = await import(
      "@/features/bus/server/bus-service"
    );
    const result = await getBusTimetableData({
      locale: locale === "en-us" ? "en-us" : "zh-cn",
      serviceDate: parsedQuery.serviceDate,
      versionKey: parsedQuery.versionKey ?? null,
      userId,
    });

    if (!result) {
      return notFound("Bus schedule is not available");
    }

    const validated = busQueryResponseSchema.parse(result);
    const headers = PRIVATE_LOCALE_CATALOG_HEADERS;
    if (calendar) return jsonResponse(validated, { headers });

    // Existing REST shapes are closed. Keep the same service selection but
    // reserve new annotations and validity information for the calendar API.
    const { service: _service, trips, ...base } = validated;
    return jsonResponse(
      {
        ...base,
        trips: trips.map(({ serviceInfo: _info, stopTimes, ...trip }) => ({
          ...trip,
          stopTimes: stopTimes.map(
            ({ estimated: _estimated, ...stop }) => stop,
          ),
        })),
      },
      { headers },
    );
  } catch (error) {
    return handleRouteError("Failed to query shuttle bus schedules", error);
  }
}

export async function getBusRoutesSearchRoute(request: Request) {
  const parsedQuery = parseRouteSearchParams(
    new URL(request.url).searchParams,
    busRouteSearchQuerySchema,
    "Invalid bus route search query",
    { logErrors: true },
  );
  if (parsedQuery instanceof Response) return parsedQuery;

  try {
    const { searchBusRoutes } = await import(
      "@/features/bus/server/bus-service"
    );
    // This payload is served `public` with a shared-cache TTL, so it must be
    // determined by the URL alone, like `resolvePublicCatalogLocale`. Every
    // builder behind `searchBusRoutes` discards the locale, so negotiating it
    // from the cookie or `Accept-Language` made a byte-identical body depend on
    // request headers a shared cache cannot key on.
    const result = await searchBusRoutes({
      destinationCampusId: parsedQuery.destinationCampusId,
      locale: parsedQuery.locale ?? DEFAULT_LOCALE,
      originCampusId: parsedQuery.originCampusId,
      serviceDate: parsedQuery.serviceDate,
      versionKey: parsedQuery.versionKey ?? null,
    });

    if (!result) {
      return notFound("Bus schedule is not available");
    }

    const { service: _service, ...search } =
      busRouteSearchResponseSchema.parse(result);
    return jsonResponse(search, {
      headers: PUBLIC_BUS_CACHE_HEADERS,
    });
  } catch (error) {
    return handleRouteError("Failed to search shuttle bus routes", error);
  }
}

export const getBusNextDeparturesRoute = (request: Request) =>
  nextDepartures(request, false);
export const getBusCalendarNextRoute = (request: Request) =>
  nextDepartures(request, true);

async function nextDepartures(request: Request, calendar: boolean) {
  const parsedQuery = parseRouteSearchParams(
    new URL(request.url).searchParams,
    busNextDeparturesQuerySchema,
    "Invalid bus next-departures query",
    { logErrors: true },
  );
  if (parsedQuery instanceof Response) return parsedQuery;

  try {
    const { getNextBusDepartures } = await import(
      "@/features/bus/server/bus-service"
    );
    const result = await getNextBusDepartures({
      atTime: parsedQuery.atTime?.toISOString(),
      dayType: parsedQuery.dayType ?? "auto",
      destinationCampusId: parsedQuery.destinationCampusId,
      includeDeparted: parsedQuery.includeDeparted ?? false,
      limit: parsedQuery.limit ?? 5,
      locale: parsedQuery.locale ?? getRequestLocale(request),
      originCampusId: parsedQuery.originCampusId,
      versionKey: parsedQuery.versionKey ?? null,
    });

    if (!result) {
      return notFound("Bus schedule is not available");
    }

    const validated = busNextDeparturesResponseSchema.parse({
      ...result,
      nextDeparture: selectNextBusDeparture(result),
    });
    const headers = TIME_SENSITIVE_PRIVATE_HEADERS;
    if (calendar) return jsonResponse(validated, { headers });
    const {
      service: _service,
      nextService: _nextService,
      departures,
      nextDeparture,
      nextAvailableDeparture,
      ...base
    } = validated;
    const withoutInfo = ({
      serviceInfo: _info,
      ...trip
    }: (typeof departures)[number]) => trip;
    return jsonResponse(
      {
        ...base,
        departures: departures.map(withoutInfo),
        nextDeparture: nextDeparture && withoutInfo(nextDeparture),
        nextAvailableDeparture:
          nextAvailableDeparture && withoutInfo(nextAvailableDeparture),
      },
      { headers },
    );
  } catch (error) {
    return handleRouteError("Failed to fetch next shuttle buses", error);
  }
}

function requireBusPreferenceOwner(request: Request, action: "read" | "write") {
  return requireExpectedViewer(request, {
    bearerScope: { feature: "workspace.bus-preferences", action },
  });
}

export async function getBusPreferencesRoute(request: Request) {
  const auth = await requireBusPreferenceOwner(request, "read");
  if (auth instanceof Response) return auth;
  const { userId } = auth;

  try {
    const { getBusPreference } = await import(
      "@/features/bus/server/bus-service"
    );
    const preference = await getBusPreference(userId);
    return jsonResponse({ preference });
  } catch (error) {
    return handleRouteError("Failed to fetch bus preferences", error);
  }
}

export async function postBusPreferencesRoute(request: Request) {
  const auth = await requireBusPreferenceOwner(request, "write");
  if (auth instanceof Response) return auth;
  const { userId } = auth;

  const parsedBody = await parseBusPreferenceBody(request);
  if (parsedBody instanceof Response) {
    return parsedBody;
  }

  try {
    const { saveBusPreference } = await import(
      "@/features/bus/server/bus-service"
    );
    const result = await saveBusPreference(userId, parsedBody);
    if (!result.ok) {
      return badRequest(result.error);
    }
    return jsonResponse({ preference: result.preference });
  } catch (error) {
    return handleRouteError("Failed to save bus preferences", error);
  }
}
