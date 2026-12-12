import type { AppLocale } from "@/i18n/config";
import { getOAuthCopy } from "./oauth-copy";

const errorKinds = {
  access_denied: "denied",
  consent_failed: "generic",
  consent_required: "request",
  invalid_client: "client",
  invalid_consent: "request",
  invalid_redirect_uri: "redirect",
  invalid_request: "request",
  invalid_scope: "scope",
  login_required: "recentAuth",
  recent_auth_required: "recentAuth",
  redirect_uri_mismatch: "redirect",
  server_error: "generic",
  state_invalid: "state",
  state_mismatch: "state",
  state_not_found: "state",
  temporarily_unavailable: "generic",
  unauthorized_client: "client",
  unsupported_response_type: "request",
} as const;

export type OAuthErrorCode = keyof typeof errorKinds;

export function isOAuthErrorCode(code: string | null): code is OAuthErrorCode {
  return code !== null && Object.hasOwn(errorKinds, code);
}

export function getOAuthErrorDetails(locale: AppLocale, code: string | null) {
  const copy = getOAuthCopy(locale);
  const kind = isOAuthErrorCode(code) ? errorKinds[code] : "generic";
  const messages = {
    client: [
      copy.errorClientTitle,
      copy.errorInvalidClient,
      copy.errorAppSupport,
    ],
    denied: [copy.errorDeniedTitle, copy.errorDenied, copy.errorPageHint],
    generic: [copy.errorPageTitle, copy.errorGeneric, copy.errorPageHint],
    recentAuth: [
      copy.errorRecentAuthTitle,
      copy.errorRecentAuthRequired,
      copy.errorAfterSignIn,
    ],
    redirect: [
      copy.errorRedirectTitle,
      copy.errorInvalidRedirectUri,
      copy.errorAppSupport,
    ],
    request: [
      copy.errorRequestTitle,
      copy.errorInvalidRequest,
      copy.errorPageHint,
    ],
    scope: [copy.errorScopeTitle, copy.errorInvalidScope, copy.errorAppSupport],
    state: [copy.errorStateTitle, copy.errorState, copy.errorStateHint],
  } as const;
  const [title, description, guidance] = messages[kind];
  return {
    title,
    description,
    guidance,
    returnHome: copy.returnHome,
    signInAgain:
      kind === "state" || kind === "recentAuth"
        ? copy.errorSignInAgain
        : undefined,
  };
}
