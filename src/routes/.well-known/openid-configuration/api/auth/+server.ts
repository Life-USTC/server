import { createOAuthDiscoveryRoute } from "@/lib/oauth/discovery-routes";

/**
 * RFC 8414-compatible path form for OpenID provider metadata.
 */
export const { GET, OPTIONS } = createOAuthDiscoveryRoute("openIdMetadata");
