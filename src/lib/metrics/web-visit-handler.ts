import type { CloudflareRateLimiter } from "@/lib/adapters/cloudflare-runtime";
import {
  writeMapActionAnalytics,
  writeWebVisitAnalytics,
} from "./analytics-engine";
import { isMapAction, MAP_ACTION_HEADER, MAP_ACTION_PATH } from "./map-action";
import {
  MAX_VISIT_SECONDS,
  VISIT_AUDIENCE_HEADER,
  VISIT_SECONDS_HEADER,
} from "./web-visit";

/** The client hint is only for aggregate visits. Never resolve a session here. */
export async function handleWebVisit(
  request: Request,
  limiter: CloudflareRateLimiter,
) {
  const url = new URL(request.url);
  const headers = request.headers;
  const response = (status: number) =>
    new Response(null, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (request.method !== "POST") return response(405);
  if (
    headers.get("origin") !== url.origin ||
    (headers.has("sec-fetch-site") &&
      headers.get("sec-fetch-site") !== "same-origin") ||
    headers.has("authorization") ||
    headers.has("cookie")
  )
    return response(403);

  if (url.search || (request.body && headers.get("content-length") !== "0"))
    return response(400);
  const map = url.pathname === MAP_ACTION_PATH;
  const action = headers.get(MAP_ACTION_HEADER);
  if (map) {
    if (
      !isMapAction(action) ||
      headers.has(VISIT_SECONDS_HEADER) ||
      headers.has(VISIT_AUDIENCE_HEADER)
    )
      return response(400);
    const limited = await checkLimit("map-action");
    if (limited) return limited;
    writeMapActionAnalytics(action);
    return response(204);
  }
  const seconds = headers.get(VISIT_SECONDS_HEADER) ?? "";
  const audience = headers.get(VISIT_AUDIENCE_HEADER) ?? "unknown";
  if (
    action !== null ||
    (audience !== "anonymous" &&
      audience !== "authenticated" &&
      audience !== "unknown") ||
    !/^[1-9]\d{0,3}$/u.test(seconds) ||
    Number(seconds) > MAX_VISIT_SECONDS
  )
    return response(400);

  const limited = await checkLimit("web-visit");
  if (limited) return limited;
  writeWebVisitAnalytics(Number(seconds), audience);
  return response(204);
  async function checkLimit(prefix: string) {
    try {
      const key = `${prefix}:${headers.get("cf-connecting-ip") ?? "unknown"}`;
      if (!(await limiter.limit({ key })).success) return response(429);
    } catch {
      return response(503);
    }
  }
}
