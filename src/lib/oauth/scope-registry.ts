import {
  isReadOnlyRestFeature,
  OAUTH_EMAIL_SCOPE,
  OAUTH_OFFLINE_ACCESS_SCOPE,
  OAUTH_OPENID_SCOPE,
  OAUTH_PROFILE_SCOPE,
  PUBLIC_REST_FEATURES,
  REST_FEATURES,
  type RestFeature,
  restReadScope,
  restWriteScope,
} from "./constants";

export { restReadScope, restWriteScope };

export type FeatureScopeRequirement = {
  feature: RestFeature;
  action: "read" | "write";
};

export function getRequiredFeatureScope(
  requirement: FeatureScopeRequirement,
): string {
  return requirement.action === "write"
    ? restWriteScope(requirement.feature)
    : restReadScope(requirement.feature);
}

export function hasRequiredFeatureScope(
  scopes: ReadonlySet<string>,
  requirement: FeatureScopeRequirement,
): boolean {
  const readScope = restReadScope(requirement.feature);
  const writeScope = restWriteScope(requirement.feature);
  return requirement.action === "write"
    ? !isReadOnlyRestFeature(requirement.feature) && scopes.has(writeScope)
    : scopes.has(readScope) ||
        (!isReadOnlyRestFeature(requirement.feature) && scopes.has(writeScope));
}

const BASE_OAUTH_SCOPES = [
  OAUTH_OPENID_SCOPE,
  OAUTH_PROFILE_SCOPE,
  OAUTH_EMAIL_SCOPE,
  OAUTH_OFFLINE_ACCESS_SCOPE,
] as const;

const SENSITIVE_OAUTH_SCOPES: ReadonlySet<string> = new Set([
  OAUTH_EMAIL_SCOPE,
  OAUTH_OFFLINE_ACCESS_SCOPE,
  restReadScope("workspace.calendar-feed"),
  restReadScope("workspace.saved-item"),
  restWriteScope("workspace.saved-item"),
  restReadScope("workspace.notice-keyword"),
  restWriteScope("workspace.notice-keyword"),
  restReadScope("workspace.reminder"),
  restWriteScope("workspace.reminder"),
  restWriteScope("workspace.notification-preference"),
  restReadScope("admin"),
  restWriteScope("admin"),
]);

export function isSensitiveOAuthScope(scope: string) {
  return SENSITIVE_OAUTH_SCOPES.has(scope);
}

function featureScopes(feature: RestFeature) {
  return isReadOnlyRestFeature(feature)
    ? [restReadScope(feature)]
    : [restReadScope(feature), restWriteScope(feature)];
}

export const PUBLIC_REST_SCOPES = PUBLIC_REST_FEATURES.flatMap(featureScopes);

export const MCP_BOOTSTRAP_SCOPE = restReadScope("account.profile");

export const PUBLIC_OAUTH_SCOPES = [
  ...BASE_OAUTH_SCOPES,
  ...PUBLIC_REST_SCOPES,
];

export const OAUTH_SCOPES = [
  ...BASE_OAUTH_SCOPES,
  ...REST_FEATURES.flatMap(featureScopes),
];

export const CLIENT_REGISTRATION_ALLOWED_SCOPES = PUBLIC_OAUTH_SCOPES;

/**
 * Full provider scope vocabulary, including admin-only scopes for clients
 * created explicitly through the admin backend.
 */
export const OAUTH_PROVIDER_SCOPES = OAUTH_SCOPES;

export function isFeatureScope(scope: string): boolean {
  return REST_FEATURES.some((feature) =>
    (featureScopes(feature) as readonly string[]).includes(scope),
  );
}

function isPublicFeatureScope(scope: string): boolean {
  return PUBLIC_REST_FEATURES.some((feature) =>
    (featureScopes(feature) as readonly string[]).includes(scope),
  );
}

export function isMcpScope(scope: string): boolean {
  return isPublicFeatureScope(scope);
}

export function hasMcpScope(scopes: readonly string[]): boolean {
  return scopes.some(isMcpScope);
}

export function expandScopeClaim(scope: unknown): Set<string> {
  const raw = Array.isArray(scope)
    ? scope
    : typeof scope === "string"
      ? scope.split(/\s+/)
      : [];
  return new Set(raw.filter((s): s is string => typeof s === "string"));
}
