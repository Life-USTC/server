import { z } from "zod";
import { getCloudflareRequestContext } from "@/lib/adapters/cloudflare-runtime";
import {
  finishGraphqlPrincipalUsage,
  type GraphqlPrincipal,
} from "@/lib/graphql/auth";
import {
  GRAPHQL_LIMITS,
  GRAPHQL_OPERATIONS_MANIFEST_VERSION,
  isWithinGraphqlBodyByteLimit,
} from "@/lib/graphql/constants";
import { persistedGraphqlOperationDefinitions } from "@/lib/graphql/operation-definitions/index";
import { RegisteredGraphqlOperationError } from "@/lib/graphql/operation-error";
import {
  buildBearerChallenge,
  INSUFFICIENT_SCOPE_ERROR,
  INVALID_TOKEN_ERROR,
} from "@/lib/mcp/auth-errors";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { mcpLocaleInputSchema } from "@/lib/mcp/tools/_shared/helper-schemas";
import { getUserId, jsonToolResult } from "@/lib/mcp/tools/_shared/helpers";
import { getOAuthMcpResourceUrl } from "@/lib/oauth/resource-urls";
import { expandScopeClaim } from "@/lib/oauth/scope-registry";

const operationIds = persistedGraphqlOperationDefinitions.map(
  (operation) => operation.id,
);
if (operationIds.length === 0) {
  throw new Error("Registered GraphQL operation runner requires operations");
}

const operationIdSchema = z
  .enum(operationIds as [string, ...string[]])
  .describe(
    "Optional approved operation ID from life-ustc://graphql/operations. Use either operationId or document.",
  );

const graphqlRunnerSecuritySchemes = [{ type: "oauth2", scopes: [] }] as const;

function graphqlToolResult(
  value: Record<string, unknown>,
  challenge?: { error: string; description: string; scopes?: string[] },
) {
  return {
    ...jsonToolResult(value, { mode: "full" }),
    ...(challenge
      ? {
          _meta: {
            "mcp/www_authenticate": [buildBearerChallenge(challenge)],
          },
        }
      : {}),
  };
}

function insufficientScope(scopes: readonly string[] | undefined) {
  if (!scopes?.length) return undefined;
  return {
    error: INSUFFICIENT_SCOPE_ERROR,
    description:
      "Additional OAuth scope is required for this GraphQL operation.",
    scopes: [...new Set(scopes)],
  };
}

export function registerGraphqlOperationTool(server: McpToolRegistrar) {
  server.registerTool(
    "graphql_operation_run",
    {
      title: "Run GraphQL Operation",
      description:
        "Runs either an arbitrary GraphQL document or one compatible registered operation. " +
        "Use the plan_graphql_operation prompt for schema-aware composition. Field resolvers " +
        "enforce exact OAuth scopes; every mutation requires confirmation.",
      inputSchema: {
        operationId: operationIdSchema.optional(),
        document: z
          .string()
          .min(1)
          .refine(isWithinGraphqlBodyByteLimit, {
            message: `Document must not exceed ${GRAPHQL_LIMITS.bodyBytes} UTF-8 bytes`,
          })
          .optional()
          .describe(
            "Arbitrary named GraphQL query or mutation built from life-ustc://graphql/schema. Use either document or operationId.",
          ),
        operationName: z
          .string()
          .regex(/^[_A-Za-z][_0-9A-Za-z]*$/)
          .max(80)
          .optional()
          .describe("Operation to select when document defines more than one."),
        variables: z
          .record(z.string(), z.unknown())
          .default({})
          .describe(
            "Variables for the selected document or registered operation.",
          ),
        confirmed: z
          .boolean()
          .optional()
          .describe(
            "Must be true for every mutation after the user confirms the described change.",
          ),
        locale: mcpLocaleInputSchema,
      },
      annotations: {
        title: "Run GraphQL Operation",
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
      },
      _meta: {
        securitySchemes: graphqlRunnerSecuritySchemes,
        "life-ustc/graphqlOperationsManifest":
          GRAPHQL_OPERATIONS_MANIFEST_VERSION,
      },
    },
    async (
      { operationId, document, operationName, variables, confirmed, locale },
      extra,
    ) => {
      const operationLabel = operationId ?? "document";
      const auth = extra.http?.authInfo;
      if (!auth) {
        const message = "Authenticated MCP user context is required.";
        return graphqlToolResult(
          {
            success: false,
            operationId: operationLabel,
            error: "UNAUTHENTICATED",
            message,
          },
          { error: INVALID_TOKEN_ERROR, description: message },
        );
      }

      const principal: GraphqlPrincipal = {
        kind: "oauth",
        userId: getUserId(auth),
        scopes: expandScopeClaim(auth.scopes),
        resource: auth.resource?.href ?? getOAuthMcpResourceUrl(),
        channel: "mcp",
        clientId: auth.clientId,
        ...(typeof auth.extra?.grantId === "string"
          ? { grantId: auth.extra.grantId }
          : {}),
        ...(typeof auth.extra?.sessionId === "string"
          ? { sessionId: auth.extra.sessionId }
          : {}),
      };

      try {
        if ((operationId == null) === (document == null)) {
          throw new RegisteredGraphqlOperationError(
            "BAD_USER_INPUT",
            "Provide exactly one of operationId or document.",
          );
        }
        const requestInfo = {
          headers: extra.http?.req
            ? Object.fromEntries(extra.http.req.headers)
            : undefined,
          requestId: getCloudflareRequestContext()?.requestId,
          url: extra.http?.req?.url,
        };
        const input = {
          variables,
          confirmed,
          locale,
          principal,
          signal: extra.mcpReq.signal,
          requestInfo,
        };
        const result = operationId
          ? await import("@/lib/graphql/operation-runner").then(
              ({ runRegisteredGraphqlOperation }) =>
                runRegisteredGraphqlOperation({ ...input, operationId }),
            )
          : await import("@/lib/graphql/document-runner").then(
              ({ runGraphqlDocument }) =>
                runGraphqlDocument({
                  ...input,
                  document: document as string,
                  operationName,
                }),
            );
        await finishGraphqlPrincipalUsage(
          principal,
          result.success ? "success" : "error",
        );
        if (result.success) return graphqlToolResult(result);
        const requiredScopes = result.errors?.flatMap((error) => {
          const value = error.extensions?.requiredScopes;
          return Array.isArray(value)
            ? value.filter(
                (scope): scope is string => typeof scope === "string",
              )
            : [];
        });
        return graphqlToolResult(result, insufficientScope(requiredScopes));
      } catch (error) {
        await finishGraphqlPrincipalUsage(principal, "error");
        if (error instanceof RegisteredGraphqlOperationError) {
          return graphqlToolResult(
            {
              success: false,
              operationId: operationLabel,
              error: error.code,
              message: error.message,
              ...(error.requiredScopes.length > 0
                ? { requiredScopes: error.requiredScopes }
                : {}),
            },
            error.code === "FORBIDDEN"
              ? insufficientScope(error.requiredScopes)
              : undefined,
          );
        }
        return graphqlToolResult({
          success: false,
          operationId: operationLabel,
          error: "INTERNAL_SERVER_ERROR",
          message: "Unexpected error.",
        });
      }
    },
  );
}
