import { createOAuthDiscoveryRoute } from "@/lib/oauth/discovery-routes";

/**
 * OpenID Connect discovery metadata for issuer `/api/auth`.
 */
export const { GET, OPTIONS } = createOAuthDiscoveryRoute("openIdMetadata");
