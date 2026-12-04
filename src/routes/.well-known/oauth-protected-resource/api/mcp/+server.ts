import { createOAuthDiscoveryRoute } from "@/lib/oauth/discovery-routes";

/**
 * Canonical RFC 9728 protected resource metadata for MCP.
 */
export const { GET, OPTIONS } = createOAuthDiscoveryRoute(
  "protectedResourceMetadata",
);
