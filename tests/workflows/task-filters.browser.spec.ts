import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
});

test("a todo date range can be corrected without losing other edits or hiding results", async ({
  page,
}) => {
  await page.goto("/workspace/todos");
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox", { name: "Search titles" });
  const more = main.getByRole("button", { name: "More conditions" });
  const sheet = page.getByRole("dialog", { name: "More conditions" });
  const first = main.getByRole("button", { name: "补交培养方案确认" });
  const next = main.getByRole("button", { name: "期末报告提交" });
  const apply = sheet.getByRole("button", { name: "Apply filters" });
  await expect(first).toBeInViewport();
  await expect(next).toBeVisible();
  await more.click();
  await expect(
    sheet.getByRole("checkbox", { name: "Incomplete", exact: true }),
  ).toBeChecked();
  await sheet.getByRole("checkbox", { name: "High", exact: true }).check();
  const comparison = sheet.getByRole("combobox", { name: /Due date/ });
  const start = sheet.getByLabel("Due date", { exact: true });
  const end = sheet.getByLabel(/Due date.*Upper bound/);
  await comparison.selectOption("between");
  await start.fill("2026-04-29");
  await apply.click();
  await expect(sheet.getByRole("alert")).toContainText("both dates");
  await expect(end).toBeFocused();
  await expect(end).toHaveAttribute("aria-invalid", "true");
  await expect(end).toHaveAccessibleDescription(/both dates/);
  await end.fill("2026-04-28");
  await apply.click();
  await expect(sheet.getByRole("alert")).toContainText("earlier date first");
  await expect(start).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await expect(first).toBeVisible();
  await expect(next).toBeVisible();
  await search.press("Enter");
  await expect(start).toHaveValue("2026-04-29");
  await expect(end).toHaveValue("2026-04-28");
  await start.fill("2026-04-28");
  await expect(sheet.getByRole("alert")).toHaveCount(0);
  await expect(start).not.toHaveAttribute("aria-invalid", "true");
  await apply.click();
  await expect(sheet).toBeHidden();
  await expect(first).toBeVisible();
  await expect(next).toHaveCount(0);

  await search.fill("期末");
  await more.click();
  await sheet.getByRole("textbox", { name: "Description" }).fill("需今日完成");
  await page.keyboard.press("Escape");
  await main
    .getByRole("button", { name: /Remove condition.*Due date/ })
    .click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("期末");
  await expect(first).toBeVisible();
  await expect(next).toBeVisible();
  await more.click();
  await expect(comparison).toHaveValue("eq");
  await expect(start).toHaveValue("");
  await expect(end).toHaveCount(0);
  await expect(
    sheet.getByRole("checkbox", { name: "High", exact: true }),
  ).toBeChecked();
  await expect(sheet.getByRole("textbox", { name: "Description" })).toHaveValue(
    "需今日完成",
  );
  await apply.click();
  await expect(first).toHaveCount(0);
  await expect(next).toBeVisible();
  await more.click();
  await sheet.getByRole("button", { name: "Reset" }).click();
  await expect(search).toHaveValue("");
  await expect(
    main.getByRole("group", { name: "Applied conditions" }),
  ).toHaveCount(0);
  await expect(first).toBeVisible();
});

test("homework cards and the table share one filter draft and recover from empty results offline", async ({
  page,
}) => {
  await page.goto("/workspace/homeworks");
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox", { name: "Search titles" });
  const cards = main.getByRole("button", { name: "Cards", exact: true });
  const table = main.getByRole("button", { name: "Table", exact: true });
  const first = main.getByRole("link", { name: "历史学期复盘作业" });
  const major = main.getByRole("link", { name: "逾期实验数据补交" });
  const more = main.getByRole("button", { name: "More conditions" });
  const sheet = page.getByRole("dialog", { name: "More conditions" });
  await expect(cards).toHaveAttribute("aria-pressed", "true");
  await expect(first).toBeInViewport();
  await expect(
    main.getByRole("button", { name: "Add homework" }),
  ).toBeInViewport();
  await expect(more).toBeEnabled();
  await page.context().setOffline(true);
  try {
    await more.click();
    await expect(
      sheet.getByRole("checkbox", { name: "Incomplete", exact: true }),
    ).toBeChecked();
    const flag = sheet.getByRole("checkbox", {
      name: "Major assignment",
      exact: true,
    });
    await flag.check();
    await page.keyboard.press("Escape");
    await expect(first).toBeVisible();
    await table.click();
    await expect(table).toHaveAttribute("aria-pressed", "true");
    await expect(
      main.getByRole("table").getByRole("link", { name: "历史学期复盘作业" }),
    ).toBeVisible();
    await more.click();
    await expect(flag).toBeChecked();
    await sheet.getByRole("button", { name: "Apply filters" }).click();
    await expect(first).toHaveCount(0);
    await expect(major).toBeVisible();
    await cards.click();
    await expect(first).toHaveCount(0);
    await expect(major).toBeVisible();
    await search.fill("Research proposal");
    await search.press("Enter");
    await expect(main.getByText("No homework under this filter")).toBeVisible();
    await expect(major).toHaveCount(0);
    await main
      .getByRole("button", { name: "Clear filter", exact: true })
      .click();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("");
    await expect(cards).toHaveAttribute("aria-pressed", "true");
    await expect(first).toBeVisible();
  } finally {
    await page.context().setOffline(false);
  }
});

test("switching from todos to homework keeps the right filters and editor after a language change", async ({
  page,
  isMobile,
}) => {
  await page.goto("/workspace/todos");
  await page.getByRole("searchbox", { name: "Search titles" }).fill("Draft");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (isMobile) await menu.tap();
  await page
    .locator("[data-shell-navigation]")
    .getByRole("link", { name: "Homework", exact: true })
    .click();
  await expect(page).toHaveURL(/\/workspace\/homeworks/);
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Add homework" }),
  ).toBeEnabled();

  try {
    await page.getByRole("button", { name: "Profile menu" }).click();
    await page.getByRole("menuitem", { name: "Language selector" }).click();
    await page.getByRole("menuitemradio", { name: "中文" }).click();
    await page.getByRole("button", { name: "添加作业" }).click();
    const editor = page.getByRole("dialog", { name: "新建作业" });
    await editor.getByRole("textbox", { name: "说明" }).fill("**阅读**");
    await editor.getByRole("tab", { name: "预览" }).click();
    await expect(
      editor.getByRole("strong").filter({ hasText: "阅读" }),
    ).toBeVisible();
    await editor.getByRole("tab", { name: "编辑" }).click();
    await expect(editor.getByRole("textbox", { name: "说明" })).toHaveValue(
      "**阅读**",
    );
  } finally {
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: "en-us" },
      }),
    ).toBeOK();
  }
});
