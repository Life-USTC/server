import type { CloudflareRateLimiter } from "@/lib/adapters/cloudflare-runtime";
import { writeWebVisitAnalytics } from "./analytics-engine";
import { MAX_VISIT_SECONDS, VISIT_SECONDS_HEADER } from "./web-visit";

/** Handle anonymous duration reports before any session or activity lookup. */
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

  const seconds = headers.get(VISIT_SECONDS_HEADER) ?? "";
  if (
    url.search ||
    // Workers can expose an empty POST as a zero-length ReadableStream.
    (request.body && headers.get("content-length") !== "0") ||
    !/^[1-9]\d{0,3}$/u.test(seconds) ||
    Number(seconds) > MAX_VISIT_SECONDS
  )
    return response(400);

  try {
    const key = `web-visit:${headers.get("cf-connecting-ip") ?? "unknown"}`;
    if (!(await limiter.limit({ key })).success) return response(429);
  } catch {
    return response(503);
  }
  writeWebVisitAnalytics(Number(seconds));
  return response(204);
}
