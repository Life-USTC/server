import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("a catalog introduction stays with its editor across a lost connection and account switch", async ({
  page,
  request,
  isMobile,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const owner = {
    email: "dev-user@debug.local",
    password: "dev-debug-password",
  };
  const draft = "Bring **two questions** to the discussion.";
  const jwId =
    Number.parseInt(crypto.randomUUID().slice(0, 7), 16) + 100_000_000;
  await db.connect();
  let teacherId: number | undefined;
  try {
    const teacher = await db.query(
      'INSERT INTO "Teacher" ("jwId", "nameCn", "nameEn") VALUES ($1, $2, $3) RETURNING id',
      [jwId, "周老师", "Zhou"],
    );
    teacherId = teacher.rows[0].id;
    const target = `/api/community/descriptions?targetType=teacher&teacherId=${teacherId}&includeHistory=true`;
    await expect(
      await page.request.post("/api/auth/sign-in/email", { data: owner }),
    ).toBeOK();
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: "en-us" },
      }),
    ).toBeOK();
    const profile = await page.request.get("/api/account/profile");
    await expect(profile).toBeOK();
    const { id } = await profile.json();
    if (isMobile) await page.setViewportSize({ width: 390, height: 819 });
    await page.goto(`/catalog/teachers/${teacherId}/introduction`);
    if (isMobile)
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
    const edit = page.getByRole("button", { name: "Edit", exact: true });
    await edit.click();
    const field = page.getByRole("textbox", { name: "Description" });
    const save = page.getByRole("button", { name: "Save", exact: true });
    const alert = page.getByRole("main").getByRole("alert");
    await expect(field).toBeFocused();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(edit).toBeFocused();
    await edit.press("Enter");
    await expect(field).toBeFocused();
    await field.fill(draft);
    await page.context().setOffline(true);
    try {
      await save.click();
      await expect(alert).toContainText("Couldn’t confirm the save");
      await expect(alert).toBeInViewport();
      await expect(field).toHaveValue(draft);
    } finally {
      await page.context().setOffline(false);
    }

    await expect(
      await page.request.post("/api/auth/sign-out", { data: {} }),
    ).toBeOK();
    await save.click();
    await expect(alert).toContainText("Signed out.");
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    await save.click();
    await expect(alert).toContainText("Account changed.");
    await expect(save).toBeFocused();
    await expect(alert).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport({ ratio: 1 });
    await expect(field).toHaveValue(draft);
    const before = await request.get(target);
    await expect(before).toBeOK();
    expect(await before.json()).toMatchObject({
      description: { id: null },
      history: [],
    });

    await expect(
      await page.request.post("/api/auth/sign-out", { data: {} }),
    ).toBeOK();
    await expect(
      await page.request.post("/api/auth/sign-in/email", { data: owner }),
    ).toBeOK();
    await save.press("Enter");
    await expect(field).toBeHidden();
    await expect(
      page.getByText("two questions", { exact: true }),
    ).toBeVisible();
    await expect(edit).toBeFocused();
    const saved = await request.get(target);
    await expect(saved).toBeOK();
    const { description, history } = await saved.json();
    expect(description).toMatchObject({ content: draft, lastEditedBy: { id } });
    expect(history).toMatchObject([
      { previousContent: null, nextContent: draft, editor: { id } },
    ]);
    const audit = await db.query(
      'SELECT "userId" FROM "AuditLog" WHERE action = $1 AND "targetId" = $2',
      ["description_edit", description.id],
    );
    expect(audit.rows).toEqual([{ userId: id }]);
  } finally {
    try {
      if (teacherId !== undefined) {
        await db.query(
          'DELETE FROM "AuditLog" WHERE "targetType" = $1 AND "targetId" IN (SELECT id FROM "Description" WHERE "teacherId" = $2)',
          ["description", teacherId],
        );
        await db.query('DELETE FROM "Description" WHERE "teacherId" = $1', [
          teacherId,
        ]);
        await db.query('DELETE FROM "Teacher" WHERE id = $1', [teacherId]);
      }
    } finally {
      await db.end();
    }
  }
});
