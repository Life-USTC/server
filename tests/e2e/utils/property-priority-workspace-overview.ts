import { expect, type Locator, type Page } from "@playwright/test";
import { navigationCount } from "./navigation-count";
import { gotoAndWaitForReady } from "./page-ready";
import {
  assertPriorityView,
  type VisiblePriorityField,
} from "./property-priority";
import type { WorkspacePriorityFixture } from "./property-priority-workspace-fixture";

const field = (
  locator: Locator,
  expected: string | RegExp,
): VisiblePriorityField => ({ locator, expected });
export async function checkWorkspaceOverviewPriorityViews(
  page: Page,
  data: WorkspacePriorityFixture,
  locale: "zh-cn" | "en-us",
  width: number,
) {
  const { todo, homework, activity } = data;
  await gotoAndWaitForReady(
    page,
    `/workspace/overview?snapshotAt=${encodeURIComponent(`${data.today}T16:00:00+08:00`)}`,
  );
  const main = page.locator("#main-content");
  const schedule = main.locator("[data-agenda-view=timeline]");
  for (const [title, time] of [
    [todo.title, "11:45"],
    [homework.title, "12:30"],
    [activity.name, "17:00"],
  ]) {
    const row = schedule
      .locator("a.row")
      .filter({ has: page.getByText(title, { exact: true }) })
      .first();
    const identity = row.locator(".record-title");
    await assertPriorityView({
      scope: row,
      identity,
      primary: { title: field(identity, title) },
      secondary: { time: field(row.locator(".when"), time) },
      tertiary: {},
    });
    if (title === activity.name)
      await expect(row.locator(".place")).toHaveText(activity.location ?? "");
  }
  if (width < 768)
    await page.getByRole("button", { name: /^(菜单|Menu)$/i }).click();
  const navigation = page.locator(
    `[data-shell-navigation="${width < 768 ? "mobile" : "desktop"}"]`,
  );
  const item = navigation
    .getByRole("listitem")
    .filter({ has: page.locator('a[href="/workspace/todos"]') });
  const title = item.getByRole("link", {
    name: locale === "en-us" ? "Todos" : "待办",
    exact: true,
  });
  const count = navigationCount(navigation, "/workspace/todos");
  await expect(count).toHaveCount(1);
  await expect(count).toHaveAttribute("data-shell-count-value", "1");
  await expect(count).toHaveText("1");
  await expect(count).toHaveAccessibleName(
    locale === "en-us"
      ? /1 pending.*undated and overdue/
      : /1 未完成.*未定日期和已逾期/,
  );
  await assertPriorityView({
    scope: item,
    identity: title.locator("span").last(),
    primary: {
      "navigation.title": field(title, locale === "en-us" ? "Todos" : "待办"),
    },
    secondary: {
      "navigation.count": {
        locator: count,
        expected:
          locale === "en-us"
            ? /1 pending.*undated and overdue/
            : /1 未完成.*未定日期和已逾期/,
        attribute: "aria-label",
      },
    },
    tertiary: {},
  });
  if (width < 768) {
    await page.keyboard.press("Escape");
  }
}
