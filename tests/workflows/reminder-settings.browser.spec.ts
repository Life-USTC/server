import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("a user can manage private reminders and opt in to QQ without changing the inbox", async ({
  page,
  isMobile,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const login = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  const preferences = "/api/workspace/notification-preferences";
  const rules = "/api/workspace/reminders";
  const noOverflow = async () => {
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  };
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  await db.connect();
  try {
    await page.goto("/account/settings/preferences#notifications");
    const table = page.getByRole("table", { name: "Notification channels" });
    const qq = table.getByRole("switch", { name: "QQ · Recurring reminders" });
    const inbox = table.getByRole("switch", {
      name: "Inbox · Recurring reminders",
    });
    await expect(qq).toBeEnabled();
    await expect(qq).not.toBeChecked();
    await expect(inbox).toBeChecked();
    await expect(table.getByRole("switch")).toHaveCount(25);
    const daily = table.getByRole("switch", { name: "Inbox · Daily forecast" });
    const copyQQ = table.getByRole("switch", { name: "QQ · Daily forecast" });
    await expect(daily).not.toBeChecked();
    await expect(copyQQ).toBeDisabled();
    await daily.press("Space");
    await expect(copyQQ).toBeEnabled();
    await expect(daily).toBeFocused();
    const time = table.getByLabel("Time (Shanghai)");
    await expect(time).toHaveValue("07:00");
    await time.fill("07:35");
    await time.blur();
    await expect(copyQQ).toBeEnabled();
    await table
      .getByLabel("Daily forecast · Campus")
      .selectOption("ustc-gaoxin");
    await expect(copyQQ).toBeEnabled();
    await copyQQ.click();
    const rain = table.getByRole("switch", { name: "Inbox · Rain alerts" });
    await expect(rain).toBeEnabled();
    await rain.click();
    await expect(copyQQ).toBeEnabled();
    await noOverflow();
    await page.reload();
    await expect(time).toHaveValue("07:35");
    await expect(table.getByLabel("Daily forecast · Campus")).toHaveValue(
      "ustc-gaoxin",
    );
    await expect(copyQQ).toBeChecked();
    await expect(
      table.getByLabel("Rain alerts · Campus").locator("option"),
    ).toHaveCount(2);
    await expect(rain).toBeChecked();
    await copyQQ.click();
    await expect(copyQQ).not.toBeChecked();
    await expect(daily).toBeChecked();
    await expect(daily).toBeEnabled();
    await noOverflow();
    await qq.press("Space");
    await expect(qq).toBeChecked();
    await expect(qq).toBeFocused();
    await expect(inbox).toBeChecked();

    // An update made via QQ between opening and saving wins the version race.
    await expect(
      await page.request.put(preferences, {
        data: { channel: "qq", categories: ["exam"], version: 1 },
      }),
    ).toBeOK();
    await qq.click();
    await expect(
      table.getByRole("switch", { name: "QQ · Upcoming classes" }),
    ).not.toBeChecked();
    await expect(qq).not.toBeChecked();
    await expect(inbox).toBeChecked();
    await page
      .getByRole("link", { name: "Manage recurring reminders" })
      .click();
    await expect(page).toHaveURL("/workspace/reminders");
    const panel = page.getByRole("region", { name: "Recurring reminders" });
    const button = (name: string) =>
      panel.getByRole("button", { name, exact: true });
    await expect(panel).toContainText("Recurring reminders are off for QQ.");
    await noOverflow();
    await button("New recurring reminder").press("Enter");
    const text = panel.getByLabel("Reminder text");
    await expect(text).toBeFocused();
    await text.fill("Prepare the lab report");
    await panel.getByText("Weekly", { exact: true }).click();
    await panel.getByLabel("Day of the week").selectOption("5");
    await panel.getByLabel("Time", { exact: true }).fill("18:20");
    await panel.getByLabel("Time zone", { exact: true }).fill("Invalid/Zone");
    await noOverflow();
    await button("Save").click();
    await expect(panel).toContainText("Check the text, time zone");
    await panel.getByLabel("Time zone", { exact: true }).fill("Asia/Shanghai");
    await button("Save").click();
    await expect(panel).toContainText("Friday · 18:20 · Asia/Shanghai");
    await expect(panel).toContainText("Next reminder");
    await button("Pause").click();
    await expect(button("Resume")).toBeEnabled();
    await button("Resume").click();
    await expect(button("Pause")).toBeEnabled();
    await button("Edit").click();
    await text.fill("Review drafts");
    const {
      data: [{ id, nextAt: _nextAt, ...rule }],
    } = await (await page.request.get(rules)).json();
    await expect(
      await page.request.put(`${rules}/${id}`, {
        data: { ...rule, text: "Updated via QQ" },
      }),
    ).toBeOK();
    await button("Save").click();
    await expect(panel).toContainText("This reminder changed elsewhere");
    await button("Refresh").click();
    await expect(panel).toContainText("Updated via QQ");
    await button("Edit").click();
    await text.fill("Review drafts");
    await panel.getByText("Cron", { exact: true }).click();
    const cron = panel.getByLabel("Cron expression");
    await cron.fill("61 8 * * 1-5");
    await expect(panel).toContainText("valid five-field cron");
    await expect(button("Save")).toBeDisabled();
    await cron.fill("30 8,17 * * MON-FRI");
    await noOverflow();
    await button("Save").click();
    await expect(panel).toContainText("30 8,17 * * MON-FRI");
    await expect(panel).toContainText("Next");
    await button("Pause").click();
    await button("Resume").click();
    await button("Edit").click();
    await expect(cron).toHaveValue("30 8,17 * * MON-FRI");
    await cron.fill("0 9 * * 1-5");
    await button("Save").click();
    await expect(panel).toContainText("0 9 * * 1-5");
    await noOverflow();
    await expect(
      panel.getByRole("heading", { name: "Review drafts" }),
    ).toBeVisible();
    await button("Delete").click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Review drafts");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(button("Delete")).toBeFocused();
    await button("Delete").click();
    await dialog.getByRole("button", { name: "Confirm deletion" }).click();
    await expect(panel).toContainText("No recurring reminders yet");
    await noOverflow();
  } finally {
    await db.query('DELETE FROM "WeatherReminder" WHERE "userId"=$1', [
      user.id,
    ]);
    await db.query('DELETE FROM "WorkspaceReminder" WHERE "userId"=$1', [
      user.id,
    ]);
    await db.query('DELETE FROM "NotificationPreference" WHERE "userId"=$1', [
      user.id,
    ]);
    await db.end();
  }
});
