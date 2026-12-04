import { expect, it, vi } from "vitest";
import { MCP_BOOTSTRAP_SCOPE } from "@/lib/oauth/scope-registry";

const { hasActiveOAuthUserGrant } = vi.hoisted(() => ({
  hasActiveOAuthUserGrant: vi.fn(),
}));
vi.mock("@/lib/oauth/active-user-grant", () => ({ hasActiveOAuthUserGrant }));
vi.mock("@/lib/mcp/urls", () => ({
  getCanonicalOAuthIssuer: () => "https://life.example/api/auth",
  getJwksUrlForOAuthVerification: () => "https://life.example/api/auth/jwks",
  getOAuthMcpResourceUrl: () => "https://life.example/api/mcp",
  getOAuthMcpResourceUrls: () => ["https://life.example/api/mcp"],
  getOAuthProtectedResourceMetadataUrl: () =>
    new URL(
      "https://life.example/.well-known/oauth-protected-resource/api/mcp",
    ),
}));

import { verifyMcpAccessTokenRequest } from "@/lib/mcp/auth-token-verification";

it.each([undefined, "Bearer invalid", "Basic invalid"])(
  "rejects %s credentials with the bootstrap scope",
  async (authorization) => {
    const result = await verifyMcpAccessTokenRequest(
      new Request("https://life.example/api/mcp", {
        method: "POST",
        headers: authorization ? { authorization } : {},
      }),
    );
    expect("response" in result).toBe(true);
    if (!("response" in result))
      throw new Error("Invalid credentials were accepted");
    expect(result.response.status).toBe(401);
    expect(result.response.headers.get("WWW-Authenticate")).toContain(
      `scope="${MCP_BOOTSTRAP_SCOPE}"`,
    );
    expect(result.response.headers.get("WWW-Authenticate")).toContain(
      "resource_metadata=",
    );
    expect(hasActiveOAuthUserGrant).not.toHaveBeenCalled();
  },
);
