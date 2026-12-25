import { expect, test } from "@playwright/test";

test("recover from browser authorization and device errors", async ({
  page,
  baseURL,
}, testInfo) => {
  if (!baseURL) throw new Error("Expected a configured test origin");
  const chinese = testInfo.project.name === "mobile";
  const locale = chinese ? "zh-cn" : "en-us";
  await page
    .context()
    .addCookies([{ name: "NEXT_LOCALE", value: locale, url: baseURL }]);

  // An unissued state must go through the real callback and recovery redirect.
  await page.goto(
    `/api/auth/callback/oidc?error=access_denied&state=${crypto.randomUUID()}`,
  );
  await expect(page).toHaveURL(/\/error\?error=state_mismatch$/);
  await page.goto(
    "/api/auth/error?error=state_mismatch&error_description=Provider%20diagnostic",
  );
  await expect(page).toHaveURL(/\/error\?error=state_mismatch$/);
  await expect(
    page.getByRole("heading", {
      name: chinese ? "登录请求已失效" : "Sign-in request expired",
    }),
  ).toBeVisible();
  await expect(page.getByText("Provider diagnostic")).toHaveCount(0);
  await page
    .getByRole("link", { name: chinese ? "重新登录" : "Sign in again" })
    .click();
  await expect(page).toHaveURL(/\/account\/sign-in\?reauth=1/);

  await page.goto("/oauth/authorize");
  await expect(
    page.getByRole("heading", {
      name: chinese ? "授权请求已失效" : "Authorization request unavailable",
    }),
  ).toBeVisible();

  await page.goto("/oauth/device?step=approve&code=ZZZZZZZZ");
  await expect(
    page.getByRole("heading", {
      name: chinese ? "未找到验证码" : "Code Not Found",
    }),
  ).toBeVisible();
  await page
    .getByRole("link", {
      name: chinese ? "重新输入验证码" : "Enter another code",
    })
    .click();
  await expect(page).toHaveURL(/\/oauth\/device$/);
  await expect(
    page.getByRole("textbox", {
      name: chinese ? "设备验证码" : "Device Code",
    }),
  ).toBeVisible();
});

test("a signed native login returns an existing visitor through sign-in before bookmark and homework consent", async ({
  page,
  request: native,
  baseURL,
}) => {
  if (!baseURL) throw new Error("Expected a configured test origin");
  const { request } = page;
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  const currentSession = async () =>
    (await (await request.get("/api/auth/get-session")).json()).session.id;
  const previous = await currentSession();
  const homework = "/api/workspace/homeworks";
  await expect(await request.get(homework)).toBeOK();
  // An invalid bearer must not fall back to the signed-in browser session.
  const rejected = await request.get(homework, {
    headers: { authorization: "Bearer invalid-token" },
  });
  expect(rejected.status()).toBe(401);
  const ordinary = await request.get(
    "/account/sign-in?prompt=login&callbackUrl=%2Fterms",
    { maxRedirects: 0 },
  );
  expect(ordinary.status()).toBe(303);
  expect(new URL(ordinary.headers().location, baseURL).pathname).toBe("/terms");

  const redirect = new URL("/", baseURL).href;
  const resource = new URL("/api/auth", baseURL).href;
  const scope =
    "openid profile workspace.saved-item:write workspace.homework:read";
  const registration = await native.post("/api/auth/oauth2/register", {
    data: {
      application_type: "native",
      client_name: "Bookmark client",
      redirect_uris: [redirect],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"],
      scope,
    },
  });
  await expect(registration).toBeOK();
  const { client_id } = await registration.json();
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const challenge = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  ).toString("base64url");
  const state = crypto.randomUUID();
  const response = await request.get("/api/auth/oauth2/authorize", {
    params: {
      client_id,
      resource,
      state,
      response_type: "code",
      prompt: "login",
      scope,
      redirect_uri: redirect,
      code_challenge: challenge,
      code_challenge_method: "S256",
      callbackUrl: "/terms",
    },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(302);
  const signed = new URL(response.headers().location, baseURL);
  expect(signed.pathname).toBe("/account/sign-in");
  await page.goto(signed.href);
  const login = page.getByRole("button", {
    name: /Debug User \(Dev\)|调试用户/,
  });
  await expect(login).toBeVisible();
  await login.click();
  await expect(page).toHaveURL((url) => url.pathname === "/oauth/authorize");
  const consent = new URL(page.url());
  expect(consent.searchParams.toString()).toEqual(
    signed.searchParams.toString(),
  );
  expect(await currentSession()).not.toBe(previous);
  await page.getByRole("button", { name: /allow|允许|授权/i }).click();
  await page.waitForURL(
    (url) => url.pathname === "/" && url.searchParams.has("code"),
  );
  const callback = new URL(page.url());
  expect(callback.searchParams.get("state")).toEqual(state);
  const token = await native.post("/api/auth/oauth2/token", {
    form: {
      client_id,
      resource,
      code: callback.searchParams.get("code") ?? "",
      redirect_uri: redirect,
      code_verifier: verifier,
      grant_type: "authorization_code",
    },
  });
  await expect(token).toBeOK();
  const { access_token } = await token.json();
  const target = "/api/workspace/saved-items/teacher/1";
  expect((await native.get(target)).status()).toBe(401);
  const headers = { authorization: `Bearer ${access_token}` };
  await expect(await native.get(homework, { headers })).toBeOK();
  const saved = await native.get(target, { headers });
  await expect(saved).toBeOK();
  expect(await saved.json()).toMatchObject({
    type: "teacher",
    id: "1",
    saved: expect.any(Boolean),
  });
});
