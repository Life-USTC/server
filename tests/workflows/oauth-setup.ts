import { type APIRequestContext, expect } from "@playwright/test";

type NativeGrant = {
  baseURL: string | undefined;
  resource: string;
  scope: string;
  clientName: string;
  redirectUri?: string;
};

/** Obtain a fresh delegated token through the real native-client consent flow. */
export async function authorizeNativeClient(
  request: APIRequestContext,
  { baseURL, resource, scope, clientName, redirectUri }: NativeGrant,
) {
  if (!baseURL) throw new Error("Missing Playwright base URL");
  const redirect = redirectUri ?? `${baseURL}/`;
  const registration = await request.post("/api/auth/oauth2/register", {
    data: {
      application_type: "native",
      client_name: clientName,
      redirect_uris: [redirect],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"],
      scope,
    },
  });
  await expect(registration).toBeOK();
  const { client_id: clientId } = await registration.json();
  const verifier = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const challenge = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  ).toString("base64url");
  const state = crypto.randomUUID();
  const authorization = await request.get("/api/auth/oauth2/authorize", {
    params: {
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirect,
      scope,
      state,
      prompt: "consent",
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource,
    },
    maxRedirects: 0,
  });
  expect(authorization.status()).toBe(302);
  const consentUrl = new URL(authorization.headers().location, baseURL);
  expect(consentUrl.pathname).toBe("/oauth/authorize");
  await expect(await request.get(consentUrl.href)).toBeOK();
  const consent = await request.post(new URL("?/consent", consentUrl).href, {
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    data: new URLSearchParams([
      ["accept", "true"],
      ["scope", scope],
      ["scopeSelectionEnabled", "true"],
      ...scope.split(" ").map((value) => ["scopes", value] as [string, string]),
      ["oauthQuery", consentUrl.searchParams.toString()],
    ]).toString(),
    maxRedirects: 0,
  });
  await expect(consent).toBeOK();
  const action = await consent.json();
  expect(action).toMatchObject({
    type: "redirect",
    status: 303,
    location: expect.any(String),
  });
  const callback = new URL(action.location, baseURL);
  expect(`${callback.origin}${callback.pathname}`).toBe(redirect);
  expect(callback.searchParams.get("state")).toBe(state);
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();
  const tokenResponse = await request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "authorization_code",
      client_id: clientId,
      code: code ?? "",
      code_verifier: verifier,
      redirect_uri: redirect,
      resource,
    },
  });
  await expect(tokenResponse).toBeOK();
  const { access_token: token } = await tokenResponse.json();
  expect(token).toBeTruthy();
  return { clientId, token };
}
