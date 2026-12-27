import { errorResponse, handleRouteError } from "@/lib/api/helpers";
import { logRouteFailure } from "@/lib/log/app-logger";

export function storageUnavailable(message: string, error: unknown) {
  const response = handleRouteError(message, error, 503);
  response.headers.set("Retry-After", "60");
  return response;
}

export function imageFailure(message: string, cacheControl: string) {
  const response = errorResponse(message, 502);
  response.headers.set("Cache-Control", cacheControl);
  return response;
}

export function imageOriginFailure(
  message: string,
  event: string,
  error: Error & { reason: string; upstreamStatus?: number },
  cacheControl: string,
) {
  logRouteFailure(message, 502, error, {
    source: "route-handler",
    event,
    originFailureReason: error.reason,
    ...(error.upstreamStatus === undefined
      ? {}
      : { upstreamStatus: error.upstreamStatus }),
  });
  return imageFailure(message, cacheControl);
}
