import { expect, test } from "@playwright/test";

test("calendar feed includes a saved task and rotating its link revokes the old credential", async ({
  page,
  playwright,
}) => {
  test.setTimeout(180_000);
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: {
        email: "dev-user@debug.local",
        password: "dev-debug-password",
      },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await page.goto("/workspace/subscriptions?calendarLink=1");
  const field = page.getByRole("dialog").getByRole("textbox");
  await expect(field).toHaveValue(/\/api\/calendar-feeds\/.*\.ics/);
  const url = await field.inputValue();
  const title = `Calendar ${crypto.randomUUID().slice(0, 8)}`;
  const dueAt = new Date(Date.now() + 86_400_000).toISOString();
  const created = await page.request.post("/api/workspace/todos", {
    data: { title, dueAt },
  });
  await expect(created).toBeOK();
  const { id } = await created.json();
  const subscriber = await playwright.request.newContext();
  try {
    await expect
      .poll(
        async () => {
          const response = await subscriber.get(url);
          return response.ok() ? await response.text() : "";
        },
        { timeout: 75_000 },
      )
      .toContain(title);
    await page.goto("/account/settings/security");
    await page
      .getByRole("button", { name: /rotate.*(calendar|link)/i })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /rotate/i })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Calendar link rotated" }),
    ).toBeVisible();
    expect((await subscriber.get(url)).status()).toBe(410);
    await page.goto("/workspace/subscriptions?calendarLink=1");
    await expect(field).toHaveValue(/\/api\/calendar-feeds\/.*\.ics/);
    const rotatedURL = await field.inputValue();
    expect(rotatedURL).not.toBe(url);
    await expect(await subscriber.get(rotatedURL)).toBeOK();
    await expect(
      await page.request.delete(`/api/workspace/todos/${id}`),
    ).toBeOK();
    await expect
      .poll(async () => await (await subscriber.get(rotatedURL)).text(), {
        timeout: 75_000,
      })
      .not.toContain(title);
  } finally {
    await subscriber.dispose();
  }
});
