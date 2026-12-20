import type * as z from "zod";
import { runCloudflareTraceSpan } from "@/lib/adapters/cloudflare-runtime";
import { capPublicCatalogCacheHeaders } from "@/lib/cache/public-data-freshness";
import { logRouteFailure } from "@/lib/log/app-logger";
import { serializeDatesDeep } from "@/lib/time/serialize-date-output";

export function handleRouteError(
  message: string,
  error: unknown,
  status = 500,
) {
  logRouteFailure(message, status, error, { source: "route-handler" });
  return errorResponse(message, status);
}

export function errorResponse(message: string, status: number) {
  return jsonResponse({ error: message }, { status });
}

export function jsonResponse(body: unknown, init?: ResponseInit) {
  return sendJson(() => JSON.stringify(serializeDatesDeep(body)), init);
}

function sendJson(serialize: () => string | undefined, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "private, no-store");
  }
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json; charset=utf-8");
  }
  capPublicCatalogCacheHeaders(headers);

  return runCloudflareTraceSpan(
    "response.serialize",
    { "response.format": "json" },
    (span) => {
      const serialized = serialize();
      const bytes =
        span?.isTraced && serialized !== undefined
          ? new TextEncoder().encode(serialized)
          : undefined;
      if (span?.isTraced) {
        span.setAttribute("http.response.body.size", bytes?.byteLength ?? 0);
      }
      return new Response(bytes ?? serialized, {
        ...init,
        headers,
      });
    },
  );
}

// A response schema may omit optional keys, but must not introduce Dates
// or other values that still need transport-specific conversion.
type JsonPayload =
  | null
  | string
  | number
  | boolean
  | JsonPayload[]
  | { [key: string]: JsonPayload | undefined };

export function schemaJsonResponse(
  schema: z.ZodType<JsonPayload>,
  body: unknown,
  init?: ResponseInit,
) {
  // Normalize once, then encode only the fields allowed by the public schema.
  const payload = schema.parse(serializeDatesDeep(body));
  return sendJson(() => JSON.stringify(payload), init);
}

export function createdJsonResponse(body: unknown, location: string) {
  return jsonResponse(body, {
    status: 201,
    headers: { Location: location },
  });
}

export function getRequestSearchParams(request: Request) {
  return new URL(request.url).searchParams;
}

export function badRequest(message: string) {
  return errorResponse(message, 400);
}

export function unauthorized(message = "Unauthorized") {
  return errorResponse(message, 401);
}

export function forbidden(message = "Forbidden") {
  return errorResponse(message, 403);
}

export function recentAuthenticationRequired() {
  return jsonResponse(
    {
      code: "RECENT_AUTH_REQUIRED",
      error:
        "Recent authentication required. Sign out and sign in again before retrying.",
    },
    { status: 403 },
  );
}

export function suspensionForbidden(reason?: string | null) {
  return jsonResponse(
    { error: "Suspended", reason: reason ?? null },
    { status: 403 },
  );
}

export function notFound(message = "Not found") {
  return errorResponse(message, 404);
}

export function gone(message = "Gone") {
  return jsonResponse({ error: message }, { status: 410 });
}

export function payloadTooLarge(message = "Payload too large") {
  return errorResponse(message, 413);
}

export function rateLimitResponse(
  reason: "limited" | "unavailable",
  retryAfterSeconds = 60,
) {
  return jsonResponse(
    {
      error:
        reason === "limited"
          ? "Rate limit exceeded"
          : "Rate limiting unavailable",
    },
    {
      status: reason === "limited" ? 429 : 503,
      headers: { "Retry-After": String(retryAfterSeconds) },
    },
  );
}

export function invalidParamResponse(paramName: string) {
  return badRequest(`Invalid ${paramName}`);
}

// Require explicit opt-in before serving fields that strict JSON clients may reject.
export function prefersJsonVariant(request: Request, mediaType: string) {
  const accept = request.headers.get("Accept")?.toLowerCase() ?? "";
  let variant = 0;
  let json = 0;
  for (const range of accept.split(",")) {
    const [type, ...params] = range.split(";").map((s) => s.trim());
    const weight = params.find((p) => p.startsWith("q="));
    const q = weight === undefined ? 1 : Number(weight.slice(2));
    if (!(q > 0 && q <= 1)) continue;
    if (type === mediaType) variant = Math.max(variant, q);
    if (type === "application/json") json = Math.max(json, q);
  }
  return variant > 0 && variant >= json;
}
