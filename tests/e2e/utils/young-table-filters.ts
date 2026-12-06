import { expect, type Page } from "@playwright/test";

export async function openYoungTableField(page: Page, name: string) {
  await page.keyboard.press("Escape");
  const labels: Record<string, RegExp> = {
    search: new URL(page.url()).pathname.endsWith("/organizers")
      ? /^(主办方|Organizer)$/i
      : /^(活动|Event)$/i,
    module: /^(二课堂模块|Module)$/i,
    activityLevel: /^(活动级别|Level)$/i,
    organizerId: /^(相关组织|Organizations)$/i,
    category: /^(类别|Category)$/i,
    status: /^(状态|Status)$/i,
    timeBasis: /^(日历依据|Calendar dates)$/i,
    active: /^(活动范围|Activity scope)$/i,
    capacity: /^(名额|Capacity)$/i,
    appliedCount: /^(名额|Capacity)$/i,
  };
  const trigger = page
    .locator('[data-slot="table-column-header"]:visible')
    .getByRole("button", { name: labels[name] });
  if (labels[name] && (await trigger.isVisible())) await trigger.click();
  else
    await page
      .locator('[data-slot="table-filter-toolbar"]')
      .getByRole("button", {
        name: /更多筛选|More filters|筛选与排序|Filter and sort/i,
      })
      .click();
  const field = page.locator(`[data-filter-field="${name}"]:visible`);
  await expect(field).toBeVisible();
  return field;
}

export async function fillYoungTableSearch(page: Page, value: string) {
  const field = await openYoungTableField(page, "search");
  await field.locator("input").fill(value);
  await page.keyboard.press("Escape");
}

export async function setYoungTableChoices(
  page: Page,
  name: string,
  values: string[],
) {
  const field = await openYoungTableField(page, name);
  const clear = field.getByRole("button", { name: /^(Clear|清除)$/i });
  await expect(clear).toBeVisible();
  if (await clear.isEnabled()) await clear.click();
  await expect(field.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(clear).toBeDisabled();
  for (const value of values) {
    const option = field.locator(
      `[role="checkbox"][id$=${JSON.stringify(`-${name === "category" ? encodeURIComponent(value) : value}`)}]`,
    );
    await option.check();
    await expect(option).toBeChecked();
  }
  await page.keyboard.press("Escape");
}

export async function applyYoungTableFilters(page: Page) {
  await page.keyboard.press("Escape");
  const form = page.locator('form[data-slot="table-filter-apply"]');
  const destination = await form.evaluate((element) => {
    const form = element as HTMLFormElement;
    const url = new URL(form.action);
    url.search = new URLSearchParams(
      [...new FormData(form)].map(([name, value]) => [name, String(value)]),
    ).toString();
    return url.href;
  });
  await Promise.all([
    page.waitForURL((url) => url.href === destination),
    form.getByRole("button", { name: /^(应用筛选|Apply filters)$/i }).click(),
  ]);
}
