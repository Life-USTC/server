import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("rename a passkey and cancel deletion of the exact saved name", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const login = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  const id = crypto.randomUUID();
  const original = "Phone $&";
  const saved = "Lab_$&_{name}_Physics2026WednesdayEvening1830EastCampus";
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "Passkey"
        (id, name, "userId", "credentialID", "publicKey", counter, "deviceType", "backedUp", "createdAt")
       VALUES ($1, $2, $3, $1, 'unused', 0, 'singleDevice', false, NOW())`,
      [id, original, user.id],
    );
    await page.goto("/account/settings/accounts");
    const field = page.getByRole("textbox", {
      name: `Rename ${original}`,
      exact: true,
    });
    await expect(field).toHaveValue(original);
    await field.fill(saved);
    await field.press("Enter");
    const renamed = page.getByRole("textbox", {
      name: `Rename ${saved}`,
      exact: true,
    });
    await expect(renamed).toHaveValue(saved);
    await page.reload();
    await expect(renamed).toHaveValue(saved);
    await renamed.fill("Unsaved edit");
    await page
      .getByRole("form", { name: saved, exact: true })
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    const dialog = page.getByRole("alertdialog", { name: "Delete passkey?" });
    await expect(dialog).toHaveAccessibleDescription(
      `After deleting ${saved}, you can no longer use it to sign in.`,
    );
    expect(
      await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(renamed).toHaveValue("Unsaved edit");
    expect(
      (
        await db.query(
          'SELECT name FROM "Passkey" WHERE id = $1 AND "userId" = $2',
          [id, user.id],
        )
      ).rows,
    ).toEqual([{ name: saved }]);
  } finally {
    await db.query('DELETE FROM "Passkey" WHERE id = $1 AND "userId" = $2', [
      id,
      user.id,
    ]);
    await db.end();
  }
});
