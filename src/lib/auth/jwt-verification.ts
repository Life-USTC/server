import { getDpopJktFromPayload, getJwks } from "better-auth/oauth2";
import type { JSONWebKeySet, JWTPayload, JWTVerifyOptions } from "jose";
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify } from "jose";
import { OAUTH_GRANT_ID_CLAIM } from "@/lib/oauth/constants";
import { expandScopeClaim } from "@/lib/oauth/scope-registry";

export interface VerifiedAccessToken {
  sub: string;
  scope: Set<string>;
  tokenScopes: string[];
  aud: string | string[];
  clientId?: string;
  grantId?: string;
  sessionId?: string;
}

export type AccessTokenJwtVerificationOptions = {
  jwksFetch?: () => Promise<JSONWebKeySet | undefined>;
  jwksCacheKey?: object;
  jwksUrl: string;
  issuer: string | string[];
  audience: string | string[];
};

function getTokenScopes(scope: unknown): string[] {
  if (typeof scope === "string") {
    return [...new Set(scope.split(/\s+/).filter(Boolean))];
  }
  if (Array.isArray(scope)) {
    return [
      ...new Set(
        scope.filter((value): value is string => typeof value === "string"),
      ),
    ];
  }
  return [];
}

export async function verifyAccessTokenJwtPayload(
  token: string,
  options: AccessTokenJwtVerificationOptions,
): Promise<JWTPayload> {
  const verifyOptions: JWTVerifyOptions &
    Required<Pick<JWTVerifyOptions, "issuer" | "audience">> = {
    issuer: options.issuer,
    audience: options.audience,
  };
  return options.jwksFetch
    ? (
        await jwtVerify(
          token,
          // getJwks retains the provider's cache and kid rotation, but rejects
          // failed refreshes instead of accepting an expired cached key set.
          createLocalJWKSet(
            await getJwks(token, {
              jwksFetch: options.jwksFetch,
              jwksCacheKey: options.jwksCacheKey,
            }),
          ),
          verifyOptions,
        )
      ).payload
    : (
        await jwtVerify(token, createRemoteJWKSet(new URL(options.jwksUrl)), {
          issuer: options.issuer,
          audience: options.audience,
        })
      ).payload;
}

export async function verifyAccessTokenJwt(
  token: string,
  options: AccessTokenJwtVerificationOptions,
): Promise<VerifiedAccessToken> {
  const payload = await verifyAccessTokenJwtPayload(token, options);
  if (getDpopJktFromPayload(payload)) {
    throw new Error("DPoP-bound access token cannot be used as a bearer token");
  }
  const sub = payload.sub;
  if (!sub) throw new Error("Missing sub claim");
  const azp = typeof payload.azp === "string" ? payload.azp : undefined;
  const clientIdClaim =
    typeof payload.client_id === "string" ? payload.client_id : undefined;
  if (azp && clientIdClaim && azp !== clientIdClaim) {
    throw new Error("Conflicting OAuth client claims");
  }
  const clientId = clientIdClaim ?? azp;
  return {
    sub,
    scope: expandScopeClaim(payload.scope),
    tokenScopes: getTokenScopes(payload.scope),
    aud: payload.aud ?? [],
    ...(clientId ? { clientId } : {}),
    ...(typeof payload[OAUTH_GRANT_ID_CLAIM] === "string"
      ? { grantId: payload[OAUTH_GRANT_ID_CLAIM] }
      : {}),
    ...(typeof payload.sid === "string" ? { sessionId: payload.sid } : {}),
  };
}
