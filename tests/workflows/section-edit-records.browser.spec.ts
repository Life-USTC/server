import { expect, type Request, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("read section edit records on demand and recover from a failed refresh", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();

  const path = "/api/community/section-homeworks/audit";
  let reads = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === path) reads++;
  });
  const show = page.getByRole("button", { name: "Edit records", exact: true });
  const history = page.getByRole("dialog", { name: "Edit records" });
  const empty = history.getByText("No edit records yet");
  const current = history.getByText("特征值综合练习", { exact: true });
  const created = history.getByText("Created", { exact: true });
  await page.goto("/catalog/sections/9902002/homework");
  await expect(show).toBeEnabled();
  expect(reads).toBe(0);

  const hold = Promise.withResolvers<void>();
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      await hold.promise;
      await route.continue();
    },
    { times: 1 },
  );
  let pending: Request;
  try {
    [pending] = await Promise.all([
      page.waitForRequest(
        (request) => new URL(request.url()).pathname === path,
      ),
      show.click(),
    ]);
    await expect(history).toBeFocused();
    await expect(history.getByRole("status")).toHaveText(
      "Loading edit records…",
    );
    await expect(empty).toHaveCount(0);
    await expect(created).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(show).toBeFocused();
  } finally {
    hold.resolve();
  }
  await expect.poll(() => pending.failure()).not.toBeNull();

  await show.click();
  await expect(current).toBeVisible();
  await expect(
    history.getByRole("listitem").filter({ hasText: "特征值综合练习" }),
  ).toContainText("Current title");
  await expect(created.first()).toBeVisible();
  await expect(history).toContainText("Dev User");
  await expect(history).not.toContainText("逾期实验数据补交");
  await page.keyboard.press("Escape");
  await expect(history).toHaveCount(0);

  await page.context().setOffline(true);
  try {
    await show.click();
    await expect(history.getByRole("alert")).toContainText(
      "Couldn’t load edit records.",
    );
    await expect(empty).toHaveCount(0);
    await expect(created).toHaveCount(0);
    await expect(current).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
  }

  await history.getByRole("button", { name: "Retry" }).click();
  await expect(current).toBeVisible();
  await expect(history.getByRole("alert")).toHaveCount(0);
  await expect(history).toBeFocused();
  expect(reads).toBe(4);
  await page.keyboard.press("Escape");
  await expect(show).toBeFocused();

  await page.goto("/catalog/sections/9902006/homework");
  await show.click();
  await expect(empty).toBeVisible();
  await expect(created).toHaveCount(0);
  await expect(history.getByRole("alert")).toHaveCount(0);
  expect(reads).toBe(5);
});
