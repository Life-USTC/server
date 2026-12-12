import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import { getSafeErrorName } from "@/lib/log/safe-error-name";
import { writeOAuthEventAnalytics } from "@/lib/metrics/analytics-engine";
import { OAUTH_TOKEN_ENDPOINT_PATH } from "@/lib/oauth/constants";
import {
  getOAuthDebugMode,
  logOAuthDebug,
  type OAuthDebugMode,
  oauthDebugCorrelationId,
} from "./oauth-debug-mode";
import {
  summarizeOAuthAuthorizeUrl,
  summarizeOAuthForwardingHeaders,
  summarizeOAuthRedirectLocation,
} from "./oauth-debug-sanitize";
import { tokenErrorBody, tokenRequestFingerprint } from "./oauth-debug-token";

function shouldLogBetterAuthPath(
  pathname: string,
  mode: Exclude<OAuthDebugMode, "off">,
): boolean {
  if (!pathname.startsWith("/api/auth")) return false;
  if (mode === "verbose") return true;
  return pathname.includes("/oauth2");
}

function stableBetterAuthResponseEvent(path: string, status: number) {
  if (status < 400) return "better-auth.response";
  if (path.includes("/callback")) return "oauth.callback.error";
  if (path === OAUTH_TOKEN_ENDPOINT_PATH || path.endsWith("/token")) {
    return "oauth.token.error_response";
  }
  return "better-auth.response";
}

function recordBetterAuthResponseAnalytics(input: {
  method: string;
  requestUrl: URL;
  response: Response;
  start: number;
  statusReason?: string;
}) {
  const { requestUrl, response } = input;
  const location = response.headers.get("location");
  const target =
    location && response.status >= 300 && response.status < 400
      ? URL.parse(location, requestUrl)
      : null;
  const redirectError =
    target?.origin === requestUrl.origin &&
    target.pathname === "/api/auth/error"
      ? target.searchParams.get("error")
      : null;
  writeOAuthEventAnalytics({
    event: redirectError
      ? "oauth.browser.error_redirect"
      : stableBetterAuthResponseEvent(requestUrl.pathname, response.status),
    ioObservedDurationMs: elapsedMs(input.start),
    method: input.method,
    path: requestUrl.pathname,
    status: response.status,
    statusReason: redirectError || input.statusReason,
  });
}

function recordBetterAuthErrorAnalytics(input: {
  error: unknown;
  method: string;
  path: string;
  start: number;
}) {
  writeOAuthEventAnalytics({
    event: "better-auth.error",
    ioObservedDurationMs: elapsedMs(input.start),
    method: input.method,
    path: input.path,
    status: 500,
    statusReason: getSafeErrorName(input.error),
  });
}

/**
 * Wrap Better Auth App Router handlers to log oauth2 (or all /api/auth in verbose mode).
 */
export async function withBetterAuthOAuthDebug(
  method: string,
  request: Request,
  run: (req: Request) => Promise<Response>,
): Promise<Response> {
  const debugMode = getOAuthDebugMode();
  const start = monotonicNowMs();
  const url = new URL(request.url);
  const path = url.pathname;

  if (debugMode === "off" || !shouldLogBetterAuthPath(path, debugMode)) {
    try {
      const res = await run(request);
      recordBetterAuthResponseAnalytics({
        method,
        requestUrl: url,
        response: res,
        start,
      });
      return res;
    } catch (err) {
      recordBetterAuthErrorAnalytics({ error: err, method, path, start });
      throw err;
    }
  }

  const correlationId = oauthDebugCorrelationId(request);
  const authorizeSummary =
    method === "GET" ? summarizeOAuthAuthorizeUrl(url) : null;
  const tokenFingerprint =
    method === "POST" && path === OAUTH_TOKEN_ENDPOINT_PATH
      ? await tokenRequestFingerprint(request)
      : undefined;

  logOAuthDebug("better-auth.request", request, {
    method,
    path,
    queryKeys: [...url.searchParams.keys()],
    forwardingSummary: summarizeOAuthForwardingHeaders(request, url),
    ...(authorizeSummary ? { authorizeSummary } : {}),
    ...(tokenFingerprint ? { tokenRequestFingerprint: tokenFingerprint } : {}),
  });

  try {
    const res = await run(request);
    const location = res.headers.get("location");
    const redirectSummary =
      res.status >= 300 && res.status < 400
        ? summarizeOAuthRedirectLocation(location ?? undefined, request.url)
        : null;
    const errorBody =
      res.status >= 400 && path === OAUTH_TOKEN_ENDPOINT_PATH
        ? await tokenErrorBody(res)
        : undefined;

    logOAuthDebug("better-auth.response", undefined, {
      correlationId,
      method,
      path,
      status: res.status,
      ioObservedDurationMs: elapsedMs(start),
      ...(redirectSummary ? { redirectSummary } : {}),
      ...(location && !redirectSummary ? { locationPresent: true } : {}),
      ...(errorBody ? { errorBody } : {}),
    });
    recordBetterAuthResponseAnalytics({
      method,
      requestUrl: url,
      response: res,
      start,
      statusReason:
        typeof errorBody?.error === "string" ? errorBody.error : undefined,
    });
    return res;
  } catch (err) {
    logOAuthDebug("better-auth.error", undefined, {
      correlationId,
      method,
      path,
      ioObservedDurationMs: elapsedMs(start),
      errorName: getSafeErrorName(err),
    });
    recordBetterAuthErrorAnalytics({ error: err, method, path, start });
    throw err;
  }
}
