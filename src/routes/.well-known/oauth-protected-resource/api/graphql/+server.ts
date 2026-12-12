import { createOAuthDiscoveryRoute } from "@/lib/oauth/discovery-routes";

const graphqlProtectedResourceMetadata = createOAuthDiscoveryRoute(
  "graphqlProtectedResourceMetadata",
);

/**
 * Canonical RFC 9728 protected resource metadata for GraphQL.
 */
export const GET = graphqlProtectedResourceMetadata.GET;

/**
 * CORS preflight for GraphQL protected resource metadata.
 */
export const OPTIONS = graphqlProtectedResourceMetadata.OPTIONS;
