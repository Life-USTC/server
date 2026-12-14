import { expect, test } from "@playwright/test";
import { Client } from "pg";

for (const kind of ["todo", "homework"] as const) {
  test(`a ${kind} draft survives sign-out and can only be saved by its original account`, async ({
    page,
    isMobile,
  }) => {
    const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
    if (!connectionString)
      throw new Error("Missing isolated workflow database");
    const db = new Client({ connectionString });
    const owner = {
      email: "dev-user@debug.local",
      password: "dev-debug-password",
    };
    const other = {
      email: "dev-admin@debug.local",
      password: "dev-admin-password",
    };
    const homework = kind === "homework";
    const title = `Practice ${crypto.randomUUID()}`;
    const details = "Review **chapter 3**";
    const saved = homework
      ? 'SELECT "createdById" AS owner FROM "Homework" WHERE title = $1'
      : 'SELECT "userId" AS owner FROM "Todo" WHERE title = $1';
    await db.connect();
    try {
      await expect(
        await page.request.post("/api/auth/sign-in/email", { data: owner }),
      ).toBeOK();
      await expect(
        await page.request.post("/api/account/preferences", {
          data: { locale: "en-us" },
        }),
      ).toBeOK();
      const account = await page.request.get("/api/account/profile");
      await expect(account).toBeOK();
      const { id } = await account.json();
      if (isMobile) await page.setViewportSize({ width: 390, height: 819 });
      await page.goto(homework ? "/workspace/homeworks" : "/workspace/todos");
      if (isMobile)
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "200%";
        });
      await page
        .getByRole("button", {
          name: homework ? "Add homework" : "Add Todo",
          exact: true,
        })
        .click();
      const dialog = page.getByRole("dialog");
      const name = dialog.getByRole("textbox", { name: "Title", exact: true });
      const content = dialog.getByRole("textbox", {
        name: homework ? "Details" : "Description",
      });
      const submit = dialog.getByRole("button", {
        name: homework ? "Create homework" : "Create Todo",
        exact: true,
      });
      const alert = dialog.getByRole("alert");
      await name.fill(title);
      await content.fill(details);

      // The shared cookie can change while the first tab keeps the editor open.
      await expect(
        await page.request.post("/api/auth/sign-out", { data: {} }),
      ).toBeOK();
      await submit.click();
      await expect(alert).toContainText("Signed out");
      expect((await db.query(saved, [title])).rows).toEqual([]);
      await expect(
        await page.request.post("/api/auth/sign-in/email", { data: other }),
      ).toBeOK();
      await submit.click();
      await expect(alert).toContainText("Account changed");
      await expect(alert).toBeInViewport({ ratio: 1 });
      await expect(submit).toBeInViewport({ ratio: 1 });
      await expect(name).toHaveValue(title);
      await expect(content).toHaveValue(details);
      expect((await db.query(saved, [title])).rows).toEqual([]);

      await expect(
        await page.request.post("/api/auth/sign-out", { data: {} }),
      ).toBeOK();
      await expect(
        await page.request.post("/api/auth/sign-in/email", { data: owner }),
      ).toBeOK();
      await submit.press("Enter");
      await expect(dialog).toBeHidden();
      expect((await db.query(saved, [title])).rows).toEqual([{ owner: id }]);
    } finally {
      try {
        if (homework) {
          await db.query(
            `WITH removed AS (DELETE FROM "Homework" WHERE title = $1 RETURNING id)
             DELETE FROM "AuditLog" WHERE "targetId" IN (SELECT id FROM removed)`,
            [title],
          );
        } else await db.query('DELETE FROM "Todo" WHERE title = $1', [title]);
      } finally {
        await db.end();
      }
    }
  });
}
