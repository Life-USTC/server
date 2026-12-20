import { type Cookies, fail, redirect } from "@sveltejs/kit";
import { verifyOAuthProviderSignedQuery } from "@/features/oauth/server/signed-oauth-query.server";
import { allowDebugAuth } from "@/lib/auth/auth-config";
import {
  buildCurrentPathCallbackUrl,
  resolveSignInCallbackUrl,
  sanitizeAuthCallbackUrl,
} from "@/lib/auth/auth-routing";
import {
  DEV_ADMIN_PROVIDER_ID,
  DEV_DEBUG_PROVIDER_ID,
  getSignInProviderIds,
} from "@/lib/auth/provider-ids";
import { hasRequestAuthSignal } from "@/lib/auth/request-auth-signal";
import { signInFromSvelteAction } from "@/lib/auth/svelte-auth-actions";
import { logServerActionError } from "@/lib/log/app-logger";
import {
  parseTermsNotice,
  providerNames,
  signInMessages,
  signInWith,
} from "./signin-page-copy";

export async function loadSignInPage({
  locals,
  request,
  url,
}: {
  locals: App.Locals;
  request: Request;
  url: URL;
}) {
  const params = url.searchParams;
  // Provider extensions can share names with the sign-in page's controls.
  const oauthContinuation =
    params.has("sig") && params.has("client_id") && params.has("redirect_uri")
      ? await verifyOAuthProviderSignedQuery(params.toString())
      : null;
  const callbackUrl = oauthContinuation
    ? buildCurrentPathCallbackUrl("/oauth/authorize", params)
    : resolveSignInCallbackUrl(Object.fromEntries(params));
  const returningToConsent =
    new URL(callbackUrl, url.origin).pathname === "/oauth/authorize";
  const session = hasRequestAuthSignal(request.headers)
    ? await import("@/lib/auth/core").then(({ getSessionFromHeaders }) =>
        getSessionFromHeaders(request.headers),
      )
    : null;
  // The native client can request a fresh session even in a signed-in browser.
  // Only the provider's verified prompt controls an OAuth continuation.
  const reauthentication = oauthContinuation
    ? Boolean(
        session?.user &&
          oauthContinuation.get("prompt")?.split(/\s+/).includes("login"),
      )
    : params.get("reauth") === "1";
  if (session?.user && !reauthentication) {
    throw redirect(303, callbackUrl);
  }

  const copy = signInMessages[locals.locale];
  const names = providerNames(locals.locale);
  const debugAuthAllowed = allowDebugAuth();
  return {
    callbackUrl,
    error: oauthContinuation ? null : params.get("error"),
    providers: getSignInProviderIds(debugAuthAllowed).map((id) => ({
      id,
      name: names[id],
      label: signInWith(copy.signInWith, names[id]),
      debug: id === DEV_DEBUG_PROVIDER_ID || id === DEV_ADMIN_PROVIDER_ID,
    })),
    copy: {
      title: copy.title,
      guidance: reauthentication
        ? returningToConsent
          ? copy.oauthReauthenticationRequired
          : copy.reauthenticationRequired
        : returningToConsent
          ? copy.oauthGuidance
          : null,
      devDebugHint: debugAuthAllowed ? copy.devDebugHint : "",
      errorAccountNotLinked: copy.errorAccountNotLinked,
      errorGeneric: copy.errorGeneric,
      passkeyCancelled: copy.passkeyCancelled,
      passkeyError: copy.passkeyError,
      passkeyPending: copy.passkeyPending,
      passkeySignIn: copy.passkeySignIn,
      termsNotice: parseTermsNotice(copy.termsNotice),
    },
    showDebugProviders: debugAuthAllowed,
  };
}

export async function signInPageDefaultAction({
  cookies,
  locals,
  request,
}: {
  cookies: Cookies;
  locals: App.Locals;
  request: Request;
}) {
  const form = await request.formData();
  const providerId = String(form.get("providerId") ?? "");
  const callbackUrl = sanitizeAuthCallbackUrl(form.get("callbackUrl"));
  try {
    const result = await signInFromSvelteAction({
      providerId,
      callbackUrl,
      headers: request.headers,
      cookies,
    });
    // result.url is the configured OAuth provider's authorize endpoint;
    // SvelteKit 3 requires an explicit opt-in for external redirects.
    throw redirect(303, result.url, { external: true });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "status" in error &&
      "location" in error
    ) {
      throw error;
    }
    logServerActionError("auth.signin.failed", error, {
      action: "signin",
      requestId: locals.requestId,
      route: "/signin",
    });
    return fail(400, {
      message: signInMessages[locals.locale].errorGeneric,
    });
  }
}
