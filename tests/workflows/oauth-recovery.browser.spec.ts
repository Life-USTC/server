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
