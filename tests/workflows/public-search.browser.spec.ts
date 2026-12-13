import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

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
