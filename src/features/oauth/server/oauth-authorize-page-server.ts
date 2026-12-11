import { isLoopbackHost } from "@better-auth/core/utils/host";
import type { ServerLoadEvent } from "@sveltejs/kit";
import { redirect } from "@sveltejs/kit";
import { isAPIError } from "better-auth/api";
import { getOAuthCopy, oauthScopeLabel } from "@/features/oauth/lib/oauth-copy";
import { buildSignInPageUrl } from "@/lib/auth/auth-routing";
import { asOAuthProviderApi } from "@/lib/oauth/provider-api";
import {
  currentOAuthAuthorizePath,
  parseOAuthScopes,
} from "./oauth-authorize-form";
import { submitOAuthConsentAction } from "./oauth-consent-action";
import { verifyOAuthProviderSignedQuery } from "./signed-oauth-query.server";

function parseOAuthHost(value: string | null) {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return null;
    return {
      host: parsed.host,
      loopback: isLoopbackHost(parsed.hostname),
    };
  } catch {
    return null;
  }
}

export const loadOAuthAuthorizePage = async ({
  locals,
  request,
  url,
}: ServerLoadEvent) => {
  const locale = locals.locale;
  if (!url.searchParams.get("client_id")) {
    return { state: "error" as const, code: "invalid_request", locale };
  }

  const { authApi, getSessionFromHeaders } = await import("@/lib/auth/core");
  const session = await getSessionFromHeaders(request.headers);
  if (!session?.user?.id) {
    throw redirect(303, buildSignInPageUrl(currentOAuthAuthorizePath(url)));
  }

  const oauthQuery = url.searchParams.toString();
  const signedQuery = await verifyOAuthProviderSignedQuery(oauthQuery);
  const clientId = signedQuery?.get("client_id");
  if (!signedQuery || !clientId) {
    return { state: "error" as const, code: "invalid_consent", locale };
  }
  const scopes = [...new Set(parseOAuthScopes(signedQuery.get("scope")))];
  const clientLocation = parseOAuthHost(clientId);
  const redirectLocation = parseOAuthHost(signedQuery.get("redirect_uri"));

  try {
    const client = await asOAuthProviderApi(authApi).getOAuthClientPublic({
      headers: request.headers,
      query: { client_id: clientId },
    });

    return {
      state: "consent" as const,
      clientName: client.client_name ?? client.client_id,
      clientHost: clientLocation?.host,
      redirectHost: redirectLocation?.host,
      redirectIsLoopback: redirectLocation?.loopback ?? false,
      oauthQuery,
      scope: scopes.join(" "),
      scopes: scopes.map((scope) => ({
        value: scope,
        label: oauthScopeLabel(locale, scope),
      })),
      copy: getOAuthCopy(locale),
      locale,
    };
  } catch (error) {
    if (isAPIError(error) && error.statusCode === 404) {
      return { state: "error" as const, code: "invalid_client", locale };
    }
    if (isAPIError(error) && error.statusCode === 401) {
      return { state: "error" as const, code: "recent_auth_required", locale };
    }
    throw error;
  }
};

export const oauthAuthorizeActions = {
  consent: submitOAuthConsentAction,
};
