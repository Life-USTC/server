import { expect, test } from "@playwright/test";
import { z } from "zod";

test("reload the current account before editing a stale profile draft", async ({
  page,
}, testInfo) => {
  const chinese = testInfo.project.name === "mobile";
  const profile = z.object({
    id: z.string().min(1),
    name: z.string(),
    username: z.string(),
    image: z.string().nullable(),
  });
  const readProfile = async () => {
    const response = await page.request.get("/api/account/profile");
    await expect(response).toBeOK();
    return profile.parse(await response.json());
  };

  const owner = {
    email: "dev-user@debug.local",
    password: "dev-debug-password",
  };
  await expect(
    await page.request.post("/api/auth/sign-in/email", { data: owner }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: chinese ? "zh-cn" : "en-us" },
    }),
  ).toBeOK();
  const original = await readProfile();
  await page.goto("/account/settings/profile");
  const main = page.getByRole("main");
  const nickname = main.getByRole("textbox", {
    name: chinese ? "昵称" : "Nickname",
  });
  const username = main.getByRole("textbox", { name: "ID", exact: true });
  const save = main.getByRole("button", {
    name: chinese ? "保存更改" : "Save changes",
    exact: true,
  });
  await expect(save).toBeEnabled();
  await expect(nickname).toHaveValue(original.name);
  await nickname.fill("Study Notes");
  await username.fill(`study-${crypto.randomUUID().slice(0, 8)}`);

  // A second tab uses the same browser session but leaves the draft open.
  await expect(
    await page.request.post("/api/auth/sign-out", { data: {} }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const current = await readProfile();
  expect(current.id).not.toBe(original.id);
  await save.click();
  await expect(main.getByRole("alert")).toContainText(
    chinese ? "个人资料未保存" : "Profile not saved",
  );
  await expect(nickname).toHaveCount(0);
  await expect(save).toHaveCount(0);
  expect(await readProfile()).toEqual(current);
  const reload = main.getByRole("button", {
    name: chinese ? "刷新页面" : "Reload page",
  });
  await expect(reload).toBeFocused();
  await reload.press("Enter");
  await expect(nickname).toHaveValue(current.name);
  await expect(username).toHaveValue(current.username);
  await expect(save).toBeEnabled();

  await expect(
    await page.request.post("/api/auth/sign-out", { data: {} }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/auth/sign-in/email", { data: owner }),
  ).toBeOK();
  expect(await readProfile()).toEqual(original);
});
