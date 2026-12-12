import type { RequestEvent } from "@sveltejs/kit";
import { createYoga } from "graphql-yoga";
import {
  RouteBodyTooLargeError,
  readBodyWithinLimit,
} from "@/lib/api/route-body-limit";
import { logAppEvent } from "@/lib/log/app-logger";
import {
  finishGraphqlPrincipalUsage,
  GraphqlAuthError,
  type GraphqlPrincipal,
} from "./auth";
import { GRAPHQL_ENDPOINT, GRAPHQL_LIMITS } from "./constants";
import {
  createGraphqlContext,
  type GraphqlContext,
  type GraphqlServerContext,
} from "./context";
import { maskGraphqlError } from "./error-masking";
import { createGraphqlObservabilityPlugin } from "./observability";
import { createDeadline } from "./request-deadline";
import { graphqlSchema } from "./schema";
import { createGraphqlSecurityPlugins } from "./security";

function graphqlErrorResponse(
  status: number,
  code: string,
  message: string,
  extensions: Record<string, unknown> = {},
) {
  return new Response(
    JSON.stringify({
      errors: [{ message, extensions: { code, ...extensions } }],
    }),
    {
      status,
      headers: {
        "cache-control": "no-store",
        "content-type": "application/graphql-response+json; charset=utf-8",
      },
    },
  );
}

function noStore(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function graphqlResponseHasErrors(response: Response) {
  if (response.status >= 400) return true;
  try {
    const payload = (await response.clone().json()) as
      | { errors?: unknown[] }
      | Array<{ errors?: unknown[] }>;
    const results = Array.isArray(payload) ? payload : [payload];
    return results.some((result) => (result.errors?.length ?? 0) > 0);
  } catch {
    return false;
  }
}

export function createGraphqlYoga(production: boolean) {
  return createYoga<GraphqlServerContext, GraphqlContext>({
    schema: graphqlSchema,
    graphqlEndpoint: GRAPHQL_ENDPOINT,
    fetchAPI: { Response },
    context: createGraphqlContext,
    graphiql: !production,
    logging: false,
    maskedErrors: { maskError: maskGraphqlError },
    batching: { limit: GRAPHQL_LIMITS.requestBatch },
    multipart: false,
    plugins: [
      createGraphqlObservabilityPlugin(),
      ...createGraphqlSecurityPlugins(production),
    ],
  });
}

export function createGraphqlRequestHandler(production: boolean) {
  const yoga = createGraphqlYoga(production);

  return async function handleGraphqlRequest(event: RequestEvent) {
    const { request } = event;
    const deadline = createDeadline(request.signal, GRAPHQL_LIMITS.timeoutMs);
    let principal: GraphqlPrincipal | undefined;

    try {
      const init: RequestInit = {
        method: request.method,
        headers: request.headers,
        signal: deadline.signal,
      };
      if (request.method === "POST") {
        init.body = await readBodyWithinLimit(
          request,
          GRAPHQL_LIMITS.bodyBytes,
          deadline.signal,
        );
      }

      const principalRef: { current?: GraphqlPrincipal } = {};
      const serverContext: GraphqlServerContext = {
        ...event,
        principalRef,
      };
      const response = await yoga.fetch(request.url, init, serverContext);
      principal = principalRef.current;
      if (principal) {
        await finishGraphqlPrincipalUsage(
          principal,
          (await graphqlResponseHasErrors(response)) ? "error" : "success",
        );
      }
      return noStore(response);
    } catch (error) {
      if (principal) await finishGraphqlPrincipalUsage(principal, "error");
      if (error instanceof GraphqlAuthError) {
        return graphqlErrorResponse(error.status, error.code, error.message, {
          requiredScopes: error.requiredScopes,
        });
      }
      if (error instanceof RouteBodyTooLargeError) {
        return graphqlErrorResponse(
          413,
          "REQUEST_TOO_LARGE",
          `GraphQL request body must not exceed ${GRAPHQL_LIMITS.bodyBytes} bytes.`,
        );
      }
      if (deadline.timedOut()) {
        return graphqlErrorResponse(
          504,
          "REQUEST_TIMEOUT",
          "GraphQL request timed out.",
        );
      }
      logAppEvent(
        "error",
        "GraphQL request failed",
        {
          event: "graphql.request.failed",
          phase: "transport",
          ...(event.locals.requestId
            ? { requestId: event.locals.requestId }
            : {}),
        },
        error,
      );
      return graphqlErrorResponse(
        500,
        "INTERNAL_SERVER_ERROR",
        "Unexpected error.",
      );
    } finally {
      deadline.cleanup();
    }
  };
}
