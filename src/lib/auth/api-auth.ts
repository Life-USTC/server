import { matchesExpectedViewer } from "@/lib/api/expected-viewer";
import {
  errorResponse,
  rateLimitResponse,
  suspensionForbidden,
  unauthorized,
} from "@/lib/api/helpers";
import { getLocalJwksVerificationOptions } from "@/lib/auth/local-jwks";
import { identifyObservedUser } from "@/lib/db/observability-context";
import {
  getJwksUrlForOAuthVerification,
  getOAuthRestAudienceUrls,
  getOAuthTokenVerificationIssuers,
} from "@/lib/mcp/urls";
import { hasActiveOAuthUserGrant } from "@/lib/oauth/active-user-grant";
import type { RestFeature } from "@/lib/oauth/constants";
import { registerOAuthRequestUsage } from "@/lib/oauth/grant-usage";
import {
  type FeatureScopeRequirement,
  hasRequiredFeatureScope,
} from "@/lib/oauth/scope-registry";
import {
  checkUserMutationRateLimit,
  USER_MUTATION_RATE_LIMIT_PERIOD_SECONDS,
  type UserMutationRateLimitTier,
} from "@/lib/security/user-mutation-rate-limit";
import {
  hasBearerAuthorizationHeader,
  parseBearerAuthorizationHeader,
} from "./authorization-header";
import { verifyAccessTokenJwt } from "./jwt-verification";
import { hasRequestAuthSignal } from "./request-auth-signal";

export type RestBearerScopeRequirement = FeatureScopeRequirement;

export type ApiPrincipal =
  | {
      kind: "session";
      userId: string;
      sessionId?: string;
    }
  | {
      kind: "oauth";
      userId: string;
      clientId: string;
      grantId?: string;
      sessionId?: string;
      scopes: Set<string>;
    };

export type RestAuthOptions = {
  bearerScope: RestBearerScopeRequirement;
  /** Only for read projections that independently filter every returned source. */
  alternativeReadFeatures?: readonly RestFeature[];
  rateLimit?: {
    action?: string;
    tier?: UserMutationRateLimitTier;
  };
};

/** Resolve either a scoped OAuth principal or a Better Auth session. */
export async function resolveApiPrincipal(
  request: Request,
  options: RestAuthOptions,
): Promise<ApiPrincipal | null> {
  const bearer = parseBearerAuthorizationHeader(request.headers);
  if (bearer) {
    // A bearer token is only meaningful when the route declares the exact
    // feature/action it accepts. Optional session-only routes must not turn an
    // unrelated OAuth scope into ambient access to private workspace data.
    const token = bearer.token ?? "";
    if (!token) return null;
    try {
      const verified = await verifyAccessTokenJwt(token, {
        ...getLocalJwksVerificationOptions(),
        jwksUrl: getJwksUrlForOAuthVerification(),
        issuer: getOAuthTokenVerificationIssuers(),
        audience: getOAuthRestAudienceUrls(),
      });
      if (
        !verified.clientId ||
        !(await hasActiveOAuthUserGrant({
          clientId: verified.clientId,
          grantId: verified.grantId,
          requireGrantBinding: true,
          scopes: verified.tokenScopes ?? [...verified.scope],
          userId: verified.sub,
        }))
      ) {
        return null;
      }

      const requirements = [options.bearerScope];
      if (options.bearerScope.action === "read") {
        for (const feature of options.alternativeReadFeatures ?? [])
          requirements.push({ feature, action: "read" });
      }
      const requirement = requirements.find((scope) =>
        hasRequiredFeatureScope(verified.scope, scope),
      );
      if (!requirement) return null;
      registerOAuthRequestUsage(request, {
        userId: verified.sub,
        clientId: verified.clientId,
        grantId: verified.grantId,
        channel: "rest",
        feature: requirement.feature,
        action: requirement.action,
      });
      identifyObservedUser(verified.sub, "oauth");
      return {
        kind: "oauth",
        userId: verified.sub,
        clientId: verified.clientId,
        ...(verified.grantId ? { grantId: verified.grantId } : {}),
        ...(verified.sessionId ? { sessionId: verified.sessionId } : {}),
        scopes: verified.scope,
      };
    } catch {
      return null;
    }
  }

  if (!hasRequestAuthSignal(request.headers)) return null;

  const { getSessionFromHeaders } = await import("@/lib/auth/core");
  const session = await getSessionFromHeaders(request.headers);
  if (!session?.user?.id) return null;
  identifyObservedUser(session.user.id, "session");
  return {
    kind: "session",
    userId: session.user.id,
    ...(session.session?.id ? { sessionId: session.session.id } : {}),
  };
}

export async function resolveScopedApiUserId(
  request: Request,
  bearerScope: RestBearerScopeRequirement,
): Promise<string | null> {
  return (await resolveApiPrincipal(request, { bearerScope }))?.userId ?? null;
}

export async function resolveSessionUserId(
  request: Request,
): Promise<string | null> {
  if (parseBearerAuthorizationHeader(request.headers)) {
    return null;
  }
  if (!hasRequestAuthSignal(request.headers)) return null;

  const { getSessionFromHeaders } = await import("@/lib/auth/core");
  const session = await getSessionFromHeaders(request.headers);
  return session?.user?.id ?? null;
}

/** Preserve public/session reads while rejecting invalid scoped Bearer credentials. */
export async function resolveOptionalApiUserId(
  request: Request,
  bearerScope: RestBearerScopeRequirement,
): Promise<string | null | Response> {
  if (hasBearerAuthorizationHeader(request.headers)) {
    const principal = await requireAuthPrincipal(request, { bearerScope });
    return principal instanceof Response ? principal : principal.userId;
  }
  return resolveSessionUserId(request);
}

export async function requireAuth(
  request: Request,
  options: RestAuthOptions,
): Promise<{ userId: string } | Response> {
  const principal = await requireAuthPrincipal(request, options);
  if (principal instanceof Response) return principal;
  return { userId: principal.userId };
}

export async function requireExpectedViewer(
  request: Request,
  options: RestAuthOptions,
) {
  const auth = await requireAuthPrincipal(request, options);
  return auth instanceof Response ? auth : checkExpectedViewer(request, auth);
}

function checkExpectedViewer(request: Request, principal: ApiPrincipal) {
  if (
    principal.kind === "session" &&
    !matchesExpectedViewer(request, principal.userId)
  ) {
    return errorResponse("The signed-in account has changed", 409);
  }
  return principal;
}

export async function requireAuthPrincipal(
  request: Request,
  options: RestAuthOptions,
): Promise<ApiPrincipal | Response> {
  const principal = await resolveApiPrincipal(request, options);
  if (!principal) return unauthorized();
  const { userId } = principal;

  const scope = options.bearerScope;
  if (scope?.action === "write") {
    const outcome = await checkUserMutationRateLimit({
      action: options.rateLimit?.action ?? `${scope.feature}:write`,
      host: new URL(request.url).host,
      tier: options.rateLimit?.tier,
      userId,
    });
    if (!outcome.allowed) {
      return rateLimitResponse(
        outcome.reason,
        USER_MUTATION_RATE_LIMIT_PERIOD_SECONDS,
      );
    }
  }

  return principal;
}

/**
 * Require write access for a REST feature.
 *
 * Currently all callers are upload routes, so it defaults to the workspace
 * upload
 * feature. Callers may override the feature when needed.
 */
export async function requireWriteAuth(
  request: Request,
  feature: RestFeature = "workspace.upload",
): Promise<{ userId: string } | Response> {
  const principal = await requireWriteAuthPrincipal(request, feature);
  return principal instanceof Response
    ? principal
    : { userId: principal.userId };
}

export async function requireWriteAuthPrincipal(
  request: Request,
  feature: RestFeature = "workspace.upload",
): Promise<ApiPrincipal | Response> {
  const principal = await resolveApiPrincipal(request, {
    bearerScope: { feature, action: "write" },
  });
  if (!principal) return unauthorized();
  const checked = checkExpectedViewer(request, principal);
  if (checked instanceof Response) return checked;
  const { userId } = principal;
  const { getViewerAuthDataForUserId } = await import("./viewer-context");
  const data = await getViewerAuthDataForUserId(userId);
  if (!data) return unauthorized();
  if (data.suspension) return suspensionForbidden(data.suspension.reason);

  const outcome = await checkUserMutationRateLimit({
    action: `${feature}:write`,
    host: new URL(request.url).host,
    userId,
  });
  if (!outcome.allowed) {
    return rateLimitResponse(
      outcome.reason,
      USER_MUTATION_RATE_LIMIT_PERIOD_SECONDS,
    );
  }
  return principal;
}
