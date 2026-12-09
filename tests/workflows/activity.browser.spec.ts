import { expect, test } from "@playwright/test";

test("serve verified Web and OAuth requests without the legacy metrics route", async ({
  baseURL,
  page,
  request,
}) => {
  expect((await request.get("/metrics")).status()).toBe(404);
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(await page.request.get("/")).toBeOK();
  await expect(await page.request.get("/api/workspace/homeworks")).toBeOK();
  await expect(await page.request.get("/api/workspace/todos")).toBeOK();
  await expect(await page.request.get("/_internal/shell-bootstrap")).toBeOK();
  const rejected = await page.request.get("/api/workspace/homeworks", {
    headers: { authorization: "Bearer invalid-token" },
  });
  expect(rejected.status()).toBe(401);

  const resource = new URL("/api/auth", baseURL).href;
  const redirectURI = new URL("/", baseURL).href;
  const scope = "openid profile workspace.homework:read";
  const registration = await page.request.post("/api/auth/oauth2/register", {
    data: {
      application_type: "native",
      client_name: `Activity workflow ${crypto.randomUUID()}`,
      redirect_uris: [redirectURI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"],
      scope,
    },
  });
  await expect(registration).toBeOK();
  const { client_id: clientId } = await registration.json();
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const challenge = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  ).toString("base64url");
  const state = crypto.randomUUID();
  const authorization = await page.request.get("/api/auth/oauth2/authorize", {
    params: {
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectURI,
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
  await page.goto(authorization.headers().location);
  await page.getByRole("button", { name: /allow|允许|授权/i }).click();
  await page.waitForURL(
    (url) => url.pathname === "/" && url.searchParams.has("code"),
  );
  const callback = new URL(page.url());
  expect(callback.searchParams.get("state")).toBe(state);
  const exchange = await page.request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "authorization_code",
      client_id: clientId,
      code: callback.searchParams.get("code") ?? "",
      code_verifier: verifier,
      redirect_uri: redirectURI,
      resource,
    },
  });
  await expect(exchange).toBeOK();
  const { access_token: token } = await exchange.json();
  await expect(
    await request.get("/api/workspace/homeworks", {
      headers: { authorization: `Bearer ${token}` },
    }),
  ).toBeOK();
});
