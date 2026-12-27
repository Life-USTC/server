import type { AuthInfo } from "@modelcontextprotocol/server";
import {
  createMcpHandler,
  isJSONRPCErrorResponse,
  isJSONRPCRequest,
  isJSONRPCResultResponse,
  type RequestId,
} from "@modelcontextprotocol/server";
import { runCloudflareTraceSpan } from "@/lib/adapters/cloudflare-runtime";
import { rateLimitResponse } from "@/lib/api/helpers";
import { isRecord } from "@/lib/is-record";
import { logAppEvent } from "@/lib/log/app-logger";
import { logOAuthDebug, oauthDebugCorrelationId } from "@/lib/log/oauth-debug";
import { monotonicNowMs } from "@/lib/log/observability-clock";
import { shouldLogSampledSuccess } from "@/lib/log/request-log-sampling";
import { getSafeErrorName } from "@/lib/log/safe-error-name";
import type { McpReplyOutcome } from "@/lib/mcp/observability-types";
import { readMcpJsonBodyWithinLimit } from "@/lib/mcp/request-body";
import { getRegisteredMcpToolCount } from "@/lib/mcp/tool-descriptors";
import {
  extractMcpToolCallNames,
  getMcpToolUsageCategory,
  getMcpWriteRateLimitAction,
  getMcpWriteRateLimitTier,
  isMcpWriteTool,
  mcpToolCallsRequireAuthentication,
} from "@/lib/mcp/tool-scopes";
import { scheduleOAuthGrantUsage } from "@/lib/oauth/grant-usage";
import {
  checkUserMutationRateLimit,
  USER_MUTATION_RATE_LIMIT_PERIOD_SECONDS,
} from "@/lib/security/user-mutation-rate-limit";
import { validateMcpOrigin, withMcpCors } from "./mcp-cors";
import {
  logMcpTransportRequest,
  type McpRequestSummary,
} from "./mcp-request-logging";
import { recordAndLogMcpResponse } from "./mcp-response-bookkeeping";
import { observeMcpResponse } from "./mcp-response-observation";

type McpOAuthUsage = {
  userId: string;
  clientId: string;
  grantId?: string;
  feature: string;
  action: "read" | "write";
};

async function finishMcpOAuthUsage(
  usage: McpOAuthUsage[],
  outcome: "success" | "error",
) {
  await Promise.all(
    usage.map(async (input) => {
      try {
        await scheduleOAuthGrantUsage({
          ...input,
          channel: "mcp",
          outcome,
        });
      } catch (error) {
        // Informational bookkeeping must not change the protocol result.
        try {
          logAppEvent("error", "mcp.oauth_usage.failed", {
            errorName: getSafeErrorName(error),
          });
        } catch {
          // A failed diagnostic must not leave an unhandled usage task.
        }
      }
    }),
  );
}

export async function handleMcpRequest(request: Request) {
  const start = monotonicNowMs();
  const requestUrl = new URL(request.url);
  const correlationId = oauthDebugCorrelationId(request);
  const logContext = { correlationId, request, requestUrl };
  let rpcSummary: McpRequestSummary | null = null;
  let toolCount: number | undefined;
  // Correlate the validated request with its final SDK response.
  const oauthUsage = new Map<RequestId, McpOAuthUsage>();
  const failPendingOAuthUsage = () => {
    const pending = [...oauthUsage.values()];
    oauthUsage.clear();
    return finishMcpOAuthUsage(pending, "error");
  };
  logMcpTransportRequest(logContext);

  try {
    const originError = validateMcpOrigin(request);
    if (originError) {
      recordAndLogMcpResponse({
        context: logContext,
        phase: "origin-rejected",
        rpcSummary,
        status: originError.status,
        start,
      });
      return originError;
    }

    const bodyResult = await runCloudflareTraceSpan("mcp.parse_body", {}, () =>
      readMcpJsonBodyWithinLimit(request),
    );
    if ("response" in bodyResult) {
      recordAndLogMcpResponse({
        context: logContext,
        phase: "body-rejected",
        rpcSummary,
        status: bodyResult.response.status,
        start,
      });
      return withMcpCors(request, bodyResult.response);
    }

    const { summarizeMcpJsonRpcBody } = await import("@/lib/mcp/observability");
    rpcSummary =
      bodyResult.body === undefined
        ? null
        : summarizeMcpJsonRpcBody(bodyResult.body);

    const toolCallNames = extractMcpToolCallNames(bodyResult.body);
    const toolNames = Array.from(new Set(toolCallNames));
    let authInfo: AuthInfo | undefined;
    if (
      request.headers.has("authorization") ||
      mcpToolCallsRequireAuthentication(toolNames)
    ) {
      const { authenticateMcpRequest } = await import("@/lib/mcp/auth");
      const authResult = await runCloudflareTraceSpan(
        "mcp.authenticate",
        { "http.request.method": request.method },
        () => authenticateMcpRequest(request, toolNames),
      );
      if ("response" in authResult) {
        const res = authResult.response;
        const www = res.headers.get("www-authenticate");
        recordAndLogMcpResponse({
          authFailureDiagnostics: authResult.authFailureDiagnostics,
          context: logContext,
          phase: "auth-rejected",
          rpcSummary,
          status: res.status,
          start,
          wwwAuthenticatePrefix: www ? www.slice(0, 120) : null,
        });
        return withMcpCors(request, res);
      }
      authInfo = authResult.authInfo;
    }

    if (authInfo && typeof authInfo.extra?.userId === "string") {
      const messages = [bodyResult.body];
      for (const message of messages) {
        if (!isJSONRPCRequest(message)) continue;
        if (
          message.method !== "tools/call" ||
          typeof message.params?.name !== "string"
        ) {
          continue;
        }
        const toolName = message.params.name;
        // graphql_operation_run records each selected field through its
        // GraphQL principal while retaining the MCP channel.
        if (toolName === "graphql_operation_run") continue;
        const usage = getMcpToolUsageCategory(toolName);
        if (!usage) continue;
        oauthUsage.set(message.id, {
          userId: authInfo.extra.userId,
          clientId: authInfo.clientId,
          grantId:
            typeof authInfo.extra.grantId === "string"
              ? authInfo.extra.grantId
              : undefined,
          feature: usage.feature,
          action: usage.action,
        });
      }
    }

    const userId = authInfo?.extra?.userId;
    if (typeof userId === "string" && userId.length > 0) {
      for (const toolName of toolCallNames) {
        if (!isMcpWriteTool(toolName)) continue;
        const outcome = await checkUserMutationRateLimit({
          action: getMcpWriteRateLimitAction(toolName),
          host: requestUrl.host,
          tier: getMcpWriteRateLimitTier(toolName),
          userId,
        });
        if (!outcome.allowed) {
          const response = rateLimitResponse(
            outcome.reason,
            USER_MUTATION_RATE_LIMIT_PERIOD_SECONDS,
          );
          recordAndLogMcpResponse({
            context: logContext,
            phase: "rate-limit-rejected",
            rpcSummary,
            status: response.status,
            start,
          });
          await failPendingOAuthUsage();
          return withMcpCors(request, response);
        }
      }
    }

    const singleTool =
      !Array.isArray(bodyResult.body) &&
      isJSONRPCRequest(bodyResult.body) &&
      bodyResult.body.method === "tools/call" &&
      toolNames.length === 1
        ? toolNames[0]
        : undefined;
    const { createMcpServer } = await import("@/lib/mcp/server");
    let protocolErrorName: string | undefined;
    let replyOutcome: McpReplyOutcome | undefined;
    const handler = createMcpHandler(
      () => {
        const server = createMcpServer(singleTool);
        toolCount = getRegisteredMcpToolCount(server);
        const connect = server.connect.bind(server);
        server.connect = async (transport) => {
          const send = transport.send.bind(transport);
          transport.send = (message, options) => {
            if (
              isJSONRPCResultResponse(message) ||
              isJSONRPCErrorResponse(message)
            ) {
              if (isJSONRPCErrorResponse(message)) {
                replyOutcome = "rpc_error";
              } else {
                const payload = message.result.structuredContent;
                if (isRecord(payload) && payload.success === false) {
                  replyOutcome = "tool_error";
                } else {
                  replyOutcome =
                    message.result.isError === true ? "sdk_error" : "success";
                }
              }
              const id = message.id;
              if (id == null) return send(message, options);
              const usage = oauthUsage.get(id);
              if (usage) {
                oauthUsage.delete(id);
                // The SDK has completed input/callback/output validation. Register
                // waitUntil before send can close the response and release its scope.
                // Delivery failure must not recount this completed operation.
                void finishMcpOAuthUsage(
                  [usage],
                  replyOutcome === "success" ? "success" : "error",
                );
              }
            }
            return send(message, options);
          };
          return connect(transport);
        };
        return server;
      },
      {
        legacy: "stateless",
        onerror: (error) => {
          protocolErrorName = getSafeErrorName(error);
        },
      },
    );

    const res = await runCloudflareTraceSpan(
      "mcp.handle_rpc",
      {
        "mcp.rpc_count": rpcSummary?.rpcCount,
      },
      async (span) => {
        const response = await handler.fetch(request, {
          authInfo,
          parsedBody: bodyResult.body,
        });
        if (toolCount !== undefined)
          span?.setAttribute("mcp.tool_count", toolCount);
        span?.setAttribute("http.response.status_code", response.status);
        return response;
      },
    );
    if (shouldLogSampledSuccess(correlationId, 10)) {
      logAppEvent("info", "mcp.transport.rpc", {
        correlationId,
        method: request.method,
        path: requestUrl.pathname,
        rpcBodyKind: rpcSummary?.bodyKind ?? "none",
        rpcCount: rpcSummary?.rpcCount ?? 0,
        rpcToolCount: rpcSummary?.toolNames.length ?? 0,
        toolCount,
      });
      logOAuthDebug("mcp.rpc", request, {
        rpcBodyKind: rpcSummary?.bodyKind ?? "none",
        rpcCount: rpcSummary?.rpcCount ?? 0,
        rpcToolCount: rpcSummary?.toolNames.length ?? 0,
        toolCount,
      });
    }

    if (res.status >= 400) await failPendingOAuthUsage();
    return observeMcpResponse(
      withMcpCors(request, res),
      (deliveryStatus, responseBytes) => {
        recordAndLogMcpResponse({
          context: logContext,
          deliveryStatus,
          errorName: protocolErrorName,
          phase: "handled",
          replyOutcome:
            replyOutcome ?? (res.status === 202 ? "notification" : undefined),
          rpcSummary,
          responseBytes,
          status: res.status,
          start,
          toolCount,
        });
      },
    );
  } catch (error) {
    await failPendingOAuthUsage();
    recordAndLogMcpResponse({
      context: logContext,
      errorName: getSafeErrorName(error),
      phase: "error",
      rpcSummary,
      status: 500,
      start,
      toolCount,
    });
    throw error;
  }
}
