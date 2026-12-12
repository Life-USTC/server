import type { RequestEvent } from "@sveltejs/kit";
import { DEV } from "esm-env";
import { runCloudflareTraceSpan } from "@/lib/adapters/cloudflare-runtime";
import { createGraphqlRequestHandler } from "@/lib/graphql/server";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

export const trailingSlash = "ignore";

// The final bundler's development condition controls the developer UI;
// production requests keep introspection disabled.
const handleGraphqlRequest = createGraphqlRequestHandler(!DEV);
const observedGraphqlRoute = observedApiRoute(
  (_request: Request, event: RequestEvent) =>
    runCloudflareTraceSpan("graphql.request", {}, () =>
      handleGraphqlRequest(event),
    ),
);
const handle: RequestHandler = (event) =>
  observedGraphqlRoute(event.request, event);

export { handle as GET, handle as OPTIONS, handle as POST };
