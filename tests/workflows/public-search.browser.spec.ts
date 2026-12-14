import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("search keeps the query offline and replaces results without reloading the page", async ({
  page,
  context,
}) => {
  await page.goto("/search?q=密码");
  const main = page.getByRole("main");
  const input = main.getByRole("combobox", { name: "Search" });
  const options = main.getByRole("option");
  const failure = main.getByRole("alert");
  await expect(options.first()).toBeVisible();
  await expect(input).toHaveValue("密码");
  await expect(input).toBeInViewport({ ratio: 1 });
  await expect(options.first()).toBeInViewport({ ratio: 1 });

  await context.setOffline(true);
  try {
    await input.fill("代数");
    await expect(failure).toHaveText("Couldn’t load search results.");
    await expect(main.getByText("No results found")).toHaveCount(0);
    await expect(options).toHaveCount(0);
    await expect(input).toHaveValue("代数");
    await expect(input).toHaveAttribute("aria-expanded", "false");
    expect(new URL(page.url()).searchParams.get("q")).toBe("代数");
  } finally {
    await context.setOffline(false);
  }

  await main.getByRole("button", { name: "Try again" }).click();
  await expect(input).toBeFocused();
  await expect(options.first()).toContainText("MATH2001");
  await expect(failure).toHaveCount(0);
  await input.press("ArrowDown");
  await expect(options.first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/catalog\/sections\/9902004$/);
  await page.goBack();
  await expect(input).toHaveValue("代数");

  await input.fill("orbital geometry");
  await expect(main.getByText("No results found")).toBeVisible();
  await expect(failure).toHaveCount(0);
  await main.getByRole("button", { name: "Clear search" }).click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await expect(page).toHaveURL("/search");
  await main.getByRole("button", { name: "IS3003" }).click();
  await expect(
    main.getByRole("group", { name: "Sections" }).getByRole("option").first(),
  ).toContainText("IS3003");
  await expect(page).toHaveURL("/search?q=IS3003");
});

test("search examples and clear stay within the current dialog", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(
    isMobile ? { width: 320, height: 680 } : { width: 768, height: 960 },
  );
  if (!isMobile) {
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
  }
  await page.goto("/catalog/courses");
  if (isMobile) {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
  } else {
    await expect(
      page.getByRole("button", { name: "Profile menu" }),
    ).toBeVisible();
  }
  const trigger = page.getByRole("button", { name: "Open search" });
  await trigger.click();
  const panel = page.getByRole("dialog");
  const field = panel.getByRole("combobox", { name: "Search" });
  await expect(field).toBeFocused();
  const viewAll = panel.getByRole("button", {
    name: "View all search results",
  });
  await expect(viewAll).toBeInViewport({ ratio: 1 });
  await expect(
    viewAll.getByText(isMobile ? "View all" : "View all search results", {
      exact: true,
    }),
  ).toBeVisible();
  expect(
    await viewAll.evaluate(
      (button) => button.scrollWidth <= button.clientWidth + 1,
    ),
  ).toBe(true);
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 300 });
    await expect(viewAll).toBeInViewport({ ratio: 1 });
    await expect(field).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 320, height: 680 });
  } else {
    await expect(field).toHaveAccessibleDescription(
      "Includes your homework and todos.",
    );
  }
  const example = panel.getByRole("button", { name: "IS3003" });
  await expect(example).toBeVisible();
  await example.click();
  await expect(field).toHaveValue("IS3003");
  await expect(field).toBeFocused();
  await expect(panel.getByRole("option").first()).toContainText("IS3003");
  await expect(page).toHaveURL("/catalog/courses");

  await field.fill("orbital geometry");
  await panel.getByRole("button", { name: "Clear search" }).click();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await expect(example).toBeVisible();
  await panel.getByRole("button", { name: "VPN" }).click();
  await expect(
    panel.getByRole("group", { name: "Links" }).getByRole("option").first(),
  ).toContainText("VPN");
  await viewAll.click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL("/search?q=VPN");
  const main = page.getByRole("main");
  await expect(main.getByRole("combobox")).toHaveValue("VPN");
  await expect(main.getByRole("option").first()).toContainText("VPN");
});

test("the search dialog recovers in landscape and opens the full results", async ({
  page,
  context,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 568, height: 280 });
  await page.goto("/catalog/sections");
  if (isMobile) {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
  }
  const trigger = page.getByRole("button", { name: "Open search" });
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox");
  await trigger.click();
  await expect(input).toBeFocused();
  await context.setOffline(true);
  try {
    await input.fill("密码");
    await expect(dialog.getByRole("alert")).toHaveText(
      "Couldn’t load search results.",
    );
    await expect(dialog.getByText("No results found")).toHaveCount(0);
    await expect(input).toHaveValue("密码");
  } finally {
    await context.setOffline(false);
  }
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(input).toBeFocused();
  await expect(dialog.getByRole("option").first()).toContainText("IS3003");
  const viewAll = dialog.getByRole("button", {
    name: "View all search results",
  });
  await expect(viewAll).toBeInViewport({ ratio: 1 });
  await expect(
    dialog.getByRole("button", { name: "Close", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  await viewAll.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("main").getByRole("combobox")).toHaveValue(
    "密码",
  );
  await expect(
    page.getByRole("main").getByRole("option").first(),
  ).toContainText("IS3003");
});

test("news search submits the whole draft from More and resets the applied URL", async ({
  page,
}) => {
  await page.goto("/news");
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox", { name: "Search", exact: true });
  await search.fill("2027 保研");
  await main.getByRole("radio", { name: "Notice" }).click();
  const more = main.getByRole("button", { name: "More filters" });
  const sheet = page.getByRole("dialog");
  await more.click();
  const fold = sheet.getByRole("checkbox", {
    name: "Group reprints of the same article",
  });
  await fold.click();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/news$/);
  await expect(search).toHaveValue("2027 保研");
  await more.click();
  await expect(fold).toBeChecked();
  await sheet.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    main.getByText("Also searched for 推荐免试 · 推免"),
  ).toBeVisible();
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    query: "2027 保研",
    type: "notice",
    fold: "1",
  });
  await main.getByRole("button", { name: "Reset" }).click();
  await expect(page).toHaveURL(/\/news$/);
  await expect(search).toHaveValue("");
  await expect(main.getByRole("radio", { name: "All" })).toBeChecked();
});

test("activity search shows expanded terms, finds a venue and recovers from no matches", async ({
  page,
}) => {
  await page.goto("/catalog/young-events");
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox", {
    name: "Name, place or organizing unit",
  });
  await search.fill("义工");
  await search.press("Enter");
  await expect(
    main.getByText("Also searched for 志愿者 · 志愿服务"),
  ).toBeVisible();
  await expect(
    main.getByRole("link", { name: "五育活动 · 志愿服务" }),
  ).toBeVisible();
  await search.fill("摄影 图书馆");
  await main.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    main.getByRole("link", { name: "社团周末活动 · 校园摄影" }),
  ).toBeVisible();
  await search.fill("摄影 潜水执照");
  await search.press("Enter");
  await expect(
    main
      .getByText("No events found", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await main.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(search).toHaveValue("");
});
