import type { OpenApiDocument } from "@/features/api-docs/lib/docs-navigation";
import { badRequest, errorResponse, notFound } from "@/lib/api/responses";
import { getOpenApiRoute } from "@/lib/api/routes/openapi";
import { observedApiRoute } from "@/lib/log/api-observability";
import { apiHelp } from "@/lib/openapi/help";
import { createCrawlerDiscoveryResponse } from "@/lib/seo/crawler-discovery-response";
import { getPublicOrigin } from "@/lib/site-url";
import type { RequestHandler } from "./$types";

// The published asset is immutable for the lifetime of a deployed Worker.
// Cache only the parsed contract, never a request or a caller's response.
let contract: OpenApiDocument | undefined;
const getHelp = observedApiRoute(async (request: Request) => {
  const url = new URL(request.url);
  const paths = url.searchParams.getAll("help");
  if (paths.length > 1 || paths[0] === "")
    return badRequest("Expected one API path template");
  if (!contract) {
    const response = await getOpenApiRoute(new Request(url.origin));
    if (!response.ok)
      return errorResponse("API documentation unavailable", 503);
    contract = (await response.json()) as OpenApiDocument;
  }
  const help = apiHelp(contract, paths[0] ?? "/api", getPublicOrigin());
  if (!help) return notFound();
  return createCrawlerDiscoveryResponse({
    request,
    body: JSON.stringify(help),
    contentType: "application/json; charset=utf-8",
  });
});

export const GET: RequestHandler = ({ request }) => getHelp(request);
