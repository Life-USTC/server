import { expect, test } from "@playwright/test";
import { Client } from "pg";

const owner = "dev-user@debug.local";
const role = /^(班级订阅身份|Section subscription role)$/;
const endpoint = "/api/workspace/subscriptions/9902001";
const membership = `
  SELECT subscription.kind
  FROM "UserSectionSubscription" subscription
  JOIN "User" u ON u.id = subscription."userId"
  JOIN "Section" s ON s.id = subscription."sectionId"
  WHERE u.email = $1 AND s."jwId" = 9902001
`;

test.beforeEach(async ({ page }) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: owner, password: "dev-debug-password" },
    }),
  ).toBeOK();
});

test("each section role persists across languages, layouts and reopening the editor", async ({
  page,
}) => {
  const subscriptions = "/api/workspace/subscriptions/current";
  const before = await page.request.get(subscriptions);
  await expect(before).toBeOK();
  const initialSections: { jwId: number; kind: string }[] = (
    await before.json()
  ).subscription.sections;
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const row = page
    .locator("main tr:visible, main [data-slot=item]:visible")
    .filter({
      has: page.locator('a[href="/catalog/sections/9902001"]'),
    });
  const edit = row.getByRole("button", { name: role });
  const dialog = page.getByRole("dialog", { name: role });
  await db.connect();
  try {
    expect((await db.query(membership, [owner])).rows).toEqual([
      { kind: "regular" },
    ]);
    for (const locale of ["zh-cn", "en-us"]) {
      await expect(
        await page.request.post("/api/account/preferences", {
          data: { locale },
        }),
      ).toBeOK();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 844 });
        if (width === 1280) {
          await page.goto("/workspace/subscriptions");
          await expect(page.locator("html")).toHaveAttribute("lang", locale);
        }
        for (const [kind, name] of [
          ["teaching_assistant", /^(助教|Teaching assistant)$/],
          ["auditor", /^(旁听|Auditor)$/],
          ["regular", /^(普通|Regular)$/],
        ] as const) {
          await edit.click();
          const option = dialog.getByRole("radio", { name });
          await option.click();
          const saved = page.waitForResponse(
            (r) =>
              r.request().method() === "PATCH" && r.url().endsWith(endpoint),
          );
          await dialog.getByRole("button", { name: /^(保存|Save)$/ }).click();
          expect((await saved).status()).toBe(200);
          await expect(dialog).toBeHidden();
          expect((await db.query(membership, [owner])).rows).toEqual([
            { kind },
          ]);
          await edit.click();
          await expect(option).toBeChecked();
          await page.keyboard.press("Escape");
        }
      }
    }
    await expect(dialog).toBeHidden();
    const after = await page.request.get(subscriptions);
    await expect(after).toBeOK();
    const sections = (await after.json()).subscription.sections;
    expect(sections).toHaveLength(initialSections.length);
    for (const { jwId, kind } of initialSections) {
      expect(sections).toContainEqual(expect.objectContaining({ jwId, kind }));
    }
  } catch (error) {
    await page.request.patch(endpoint, { data: { kind: "regular" } });
    throw error;
  } finally {
    await db.end();
  }
});

test("a section role stays selected and a failed save can be retried without losing the editor", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await page.goto("/workspace/subscriptions");
  const row = page
    .locator("main tr:visible, main [data-slot=item]:visible")
    .filter({
      has: page.locator('a[href="/catalog/sections/9902001"]'),
    });
  const edit = row.getByRole("button", { name: role });
  const dialog = page.getByRole("dialog", { name: role });
  await edit.click();
  await expect(dialog).toContainText("IS3003.01");
  const choices = dialog.getByRole("radiogroup", { name: role });
  const regular = choices.getByRole("radio", { name: "Regular" });
  await regular.click();
  await expect(regular).toBeChecked();
  const auditor = dialog.getByRole("radio", { name: "Auditor" });
  await regular.press("ArrowRight");
  await expect(auditor).toBeFocused();
  await expect(auditor).toBeChecked();
  const save = dialog.getByRole("button", { name: "Save" });
  await page.context().setOffline(true);
  try {
    await save.click();
    await expect(dialog.getByRole("alert")).toContainText(
      "Couldn’t confirm the role change. Try again.",
    );
    await expect(auditor).toBeChecked();
  } finally {
    await page.context().setOffline(false);
  }

  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    // Hold just this membership until the user tries to dismiss the pending edit.
    await db.query("BEGIN");
    try {
      await db.query("SET LOCAL idle_in_transaction_session_timeout = '8s'");
      expect(
        (await db.query(`${membership} FOR UPDATE OF subscription`, [owner]))
          .rows,
      ).toEqual([{ kind: "regular" }]);
      const saving = page.waitForRequest(
        (request) =>
          request.method() === "PATCH" && request.url().endsWith(endpoint),
      );
      await save.click();
      await saving;
      await page.keyboard.press("Escape");
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole("button", { name: "Saving…" }),
      ).toBeDisabled();
      await expect(auditor).toBeDisabled();
      await expect(
        dialog.getByRole("button", { name: "Cancel" }),
      ).toBeDisabled();
      await expect(dialog.getByRole("button", { name: "Close" })).toHaveCount(
        0,
      );
    } finally {
      await db.query("ROLLBACK");
    }
    await expect(dialog).toBeHidden();
    expect((await db.query(membership, [owner])).rows).toEqual([
      { kind: "auditor" },
    ]);
    await edit.click();
    await expect(auditor).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  } finally {
    await db.end();
    await expect(
      await page.request.patch(endpoint, { data: { kind: "regular" } }),
    ).toBeOK();
  }
});
