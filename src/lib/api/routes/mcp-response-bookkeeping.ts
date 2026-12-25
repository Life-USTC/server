import { elapsedMs } from "@/lib/log/observability-clock";
import type { McpAuthFailureDiagnostics } from "@/lib/mcp/auth-errors";
import {
  clientAttribution,
  safeProtocolFamily,
} from "@/lib/mcp/client-attribution";
import type {
  McpDeliveryStatus,
  McpReplyOutcome,
  McpResponsePhase,
} from "@/lib/mcp/observability-types";
import { MCP_REQUEST_BODY_LIMIT_BYTES } from "@/lib/mcp/request-body";
import { writeMcpTransportAnalytics } from "@/lib/metrics/analytics-engine";
import {
  logMcpTransportResponse,
  type McpRequestSummary,
} from "./mcp-request-logging";

export function recordAndLogMcpResponse(input: {
  authFailureDiagnostics?: McpAuthFailureDiagnostics | null;
  context: {
    correlationId: string;
    request: Request;
    requestUrl: URL;
  };
  deliveryStatus?: McpDeliveryStatus;
  errorName?: string;
  phase: McpResponsePhase;
  replyOutcome?: McpReplyOutcome;
  rpcSummary: McpRequestSummary | null;
  start: number;
  responseBytes?: number;
  status: number;
  toolCount?: number;
  wwwAuthenticatePrefix?: string | null;
}) {
  const ioObservedDurationMs = elapsedMs(input.start);
  const hasError =
    input.status >= 400 ||
    input.phase === "error" ||
    input.deliveryStatus === "failed" ||
    input.replyOutcome === "tool_error" ||
    input.replyOutcome === "sdk_error" ||
    input.replyOutcome === "rpc_error";
  const responseIncomplete =
    input.deliveryStatus !== undefined &&
    (input.deliveryStatus !== "complete" ||
      (input.status < 400 && input.replyOutcome === undefined));
  logMcpTransportResponse({
    authFailureDiagnostics: input.authFailureDiagnostics,
    context: input.context,
    deliveryStatus: input.deliveryStatus,
    ioObservedDurationMs,
    errorName: input.errorName,
    hasError,
    phase: input.phase,
    replyOutcome: input.replyOutcome,
    responseBytes: input.responseBytes,
    responseIncomplete,
    rpcSummary: input.rpcSummary,
    status: input.status,
    toolCount: input.toolCount,
    wwwAuthenticatePrefix: input.wwwAuthenticatePrefix,
  });
  const headers = input.context.request.headers;
  writeMcpTransportAnalytics({
    client: clientAttribution(input.rpcSummary?.client, headers),
    protocolFamily: safeProtocolFamily(
      input.rpcSummary?.protocolVersion ??
        headers.get("mcp-protocol-version") ??
        undefined,
    ),
    deliveryStatus: input.deliveryStatus,
    errorName: input.errorName,
    hasError,
    ioObservedDurationMs,
    method: input.context.request.method,
    path: input.context.requestUrl.pathname,
    phase: input.phase,
    replyOutcome: input.replyOutcome,
    rpcSummary: input.rpcSummary,
    responseIncomplete,
    status: input.status,
    requestBytes: requestContentLength(input.context.request),
    responseBytes: input.responseBytes,
    toolCount: input.toolCount,
  });
  return ioObservedDurationMs;
}

function requestContentLength(request: Request) {
  const header = request.headers.get("content-length");
  if (!header || !/^\d+$/.test(header)) return undefined;
  const length = Number(header);
  return Number.isSafeInteger(length)
    ? Math.min(length, MCP_REQUEST_BODY_LIMIT_BYTES + 1)
    : undefined;
}
