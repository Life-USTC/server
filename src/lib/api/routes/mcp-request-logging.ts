import { logAppEvent } from "@/lib/log/app-logger";
import { logOAuthDebug } from "@/lib/log/oauth-debug";
import {
  shouldLogSampledSuccess,
  shouldLogSuccessfulRequest,
} from "@/lib/log/request-log-sampling";
import type { McpAuthFailureDiagnostics } from "@/lib/mcp/auth-errors";
import type {
  McpDeliveryStatus,
  McpReplyOutcome,
  McpResponsePhase,
} from "@/lib/mcp/observability-types";
import { hasExplicitMcpToolScopes } from "@/lib/mcp/tool-scopes";

export type McpRequestSummary = Awaited<
  ReturnType<
    typeof import("@/lib/mcp/observability")["summarizeMcpJsonRpcRequest"]
  >
>;

function safeRpcSummary(summary: McpRequestSummary | null, request: Request) {
  if (!summary) return undefined;
  const rpcMethod = safeRpcMethod(summary.methods);
  const toolName = summary.toolNames[0];
  const registeredToolName =
    toolName && hasExplicitMcpToolScopes(toolName) ? toolName : "unknown";
  return {
    rpcBodyKind: summary.bodyKind,
    rpcCount: summary.rpcCount,
    rpcToolCount: summary.toolNames.length,
    rpcMethod,
    toolName: rpcMethod === "tools/call" ? registeredToolName : undefined,
    protocolFamily: safeProtocolFamily(
      summary.protocolVersion ??
        request.headers.get("mcp-protocol-version") ??
        undefined,
    ),
  };
}

// Only closed categories enter transport logs; never echo client-controlled names.
function safeRpcMethod(methods: string[]) {
  if (methods.length !== 1) return "other";
  switch (methods[0]) {
    case "initialize":
    case "server/discover":
    case "tools/list":
    case "tools/call":
    case "notifications/initialized":
      return methods[0];
    default:
      return "other";
  }
}

function safeProtocolFamily(version: string | undefined) {
  if (version === undefined) return "unspecified";
  if (version === "2026-07-28") return "modern";
  if (
    [
      "2024-10-07",
      "2024-11-05",
      "2025-03-26",
      "2025-06-18",
      "2025-11-25",
    ].includes(version)
  )
    return "legacy";
  return "other";
}

function safeContentType(request: Request) {
  const value = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (value.includes("application/json")) return "json";
  if (value.includes("text/event-stream")) return "sse";
  return value ? "other" : "none";
}

type McpLogContext = {
  correlationId: string;
  request: Request;
  requestUrl: URL;
};

export function logMcpTransportRequest({
  correlationId,
  request,
  requestUrl,
}: McpLogContext) {
  if (!shouldLogSampledSuccess(correlationId, 10)) return;
  logAppEvent("info", "mcp.transport.request", {
    correlationId,
    method: request.method,
    path: requestUrl.pathname,
    acceptPresent: request.headers.has("accept"),
    contentType: safeContentType(request),
    originPresent: request.headers.has("origin"),
    mcpProtocolVersionPresent: request.headers.has("mcp-protocol-version"),
    mcpSessionIdPresent: request.headers.has("mcp-session-id"),
  });
  logOAuthDebug("mcp.request", request, {
    method: request.method,
    path: requestUrl.pathname,
    acceptPresent: request.headers.has("accept"),
    contentType: safeContentType(request),
  });
}

export function logMcpTransportResponse({
  context,
  deliveryStatus,
  hasError,
  ioObservedDurationMs,
  errorName,
  phase,
  replyOutcome,
  responseBytes,
  responseIncomplete,
  rpcSummary,
  status,
  authFailureDiagnostics,
  toolCount,
  wwwAuthenticatePrefix,
}: {
  authFailureDiagnostics?: McpAuthFailureDiagnostics | null;
  context: McpLogContext;
  deliveryStatus?: McpDeliveryStatus;
  errorName?: string;
  hasError: boolean;
  ioObservedDurationMs: number;
  phase: McpResponsePhase;
  replyOutcome?: McpReplyOutcome;
  responseBytes?: number;
  responseIncomplete: boolean;
  rpcSummary: McpRequestSummary | null;
  status: number;
  toolCount?: number;
  wwwAuthenticatePrefix?: string | null;
}) {
  const { correlationId, request, requestUrl } = context;
  if (
    !hasError &&
    !responseIncomplete &&
    !shouldLogSuccessfulRequest({
      durationMs: ioObservedDurationMs,
      requestId: correlationId,
      samplePercent: 10,
      status,
    })
  ) {
    return;
  }
  const observation = {
    status,
    ioObservedDurationMs,
    phase,
    hasError,
    deliveryStatus,
    replyOutcome,
    responseBytes,
    responseIncomplete,
    ...safeRpcSummary(rpcSummary, request),
    ...(errorName === undefined ? {} : { errorName }),
    ...(authFailureDiagnostics ?? {}),
    ...(toolCount === undefined ? {} : { toolCount }),
    ...(wwwAuthenticatePrefix === undefined ? {} : { wwwAuthenticatePrefix }),
  };
  const serverError =
    phase === "error" || status >= 500 || deliveryStatus === "failed";
  const sdkOrRpcError =
    status < 400 &&
    (replyOutcome === "sdk_error" || replyOutcome === "rpc_error");
  logAppEvent(
    serverError || sdkOrRpcError
      ? "error"
      : hasError && status < 400
        ? "warn"
        : "info",
    "mcp.transport.response",
    {
      correlationId,
      method: request.method,
      path: requestUrl.pathname,
      ...observation,
    },
  );
  logOAuthDebug("mcp.response", request, observation);
}
