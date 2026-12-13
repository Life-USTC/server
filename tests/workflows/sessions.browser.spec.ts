import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("review a session before revoking it and keep the current device signed in", async ({
  page,
  request,
}) => {
  const login = "/api/auth/sign-in/email";
  const credentials = {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  };
  await expect(await request.post(login, credentials)).toBeOK();
  const sessionPath = "/api/auth/get-session";
  const other = (await (await request.get(sessionPath)).json()).session;
  await expect(await page.request.post(login, credentials)).toBeOK();
  await page.goto("/account/settings/security");
  const list = page.getByRole("region", { name: "Active sessions" });
  const current = list
    .getByRole("listitem")
    .filter({ hasText: "Current session" });
  const row = list.locator(`[data-session-id="${other.id}"]`);
  const remove = row.getByRole("button", { name: "Revoke session" });
  const dialog = page.getByRole("alertdialog", { name: "Revoke sessions?" });
  await expect(remove).toBeEnabled();
  const [details] = await row.getByText(/^Signed in/).allInnerTexts();
  await remove.click();
  await expect(dialog).toContainText(
    "Your current session will stay signed in.",
  );
  await expect(dialog).toContainText(details.split("\n")[0]);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(remove).toBeEnabled();
  await expect(current).toHaveCount(1);
  await remove.click();
  const confirm = dialog.getByRole("button", { name: "Confirm revocation" });
  await confirm.click();
  await expect(row).toHaveCount(0);
  await expect(current).toHaveCount(1);
  await expect(dialog).toBeHidden();
  expect(await (await request.get(sessionPath)).json()).toBeNull();

  await expect(await request.post(login, credentials)).toBeOK();
  await page.reload();
  await list.getByRole("button", { name: "Revoke other sessions" }).click();
  await confirm.click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(current).toHaveCount(1);
  expect(await (await request.get(sessionPath)).json()).toBeNull();

  await list.getByRole("button", { name: "Revoke all sessions" }).click();
  await expect(dialog).toContainText("including this one");
  await confirm.click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/account/sign-in" &&
      url.searchParams.get("callbackUrl") === "/account/settings/security",
  );
  expect(await (await page.request.get(sessionPath)).json()).toBeNull();
});

test("account deletion clears the typed confirmation on cancel and explains a stale session", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const active = await page.request.get("/api/auth/get-session");
  await expect(active).toBeOK();
  const { session } = await active.json();

  await page.goto("/account/settings/danger");
  const open = page
    .getByRole("main")
    .getByRole("button", { name: "Delete Account" });
  await open.click();
  const dialog = page.getByRole("alertdialog", {
    name: "Delete your Life@USTC account?",
  });
  const field = dialog.getByRole("textbox", { name: /Type DELETE/ });
  const submit = dialog.getByRole("button", { name: "Delete Account" });
  await field.fill("delete");
  await expect(submit).toBeDisabled();
  await field.fill("DELETE");
  await expect(submit).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await open.click();
  await expect(field).toHaveValue("");
  await expect(submit).toBeDisabled();

  // The owner signed in recently enough to open settings, then the session aged.
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const aged = await db.query(
      `UPDATE "Session" SET "createdAt" = NOW() - INTERVAL '16 minutes' WHERE id = $1`,
      [session.id],
    );
    expect(aged.rowCount).toBe(1);
    await field.fill("DELETE");
    await submit.click();
    await expect(dialog.getByRole("alert")).toContainText(
      "sign out and sign in again",
    );
    await expect(field).toHaveValue("DELETE");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(open).toBeEnabled();
    const stillSignedIn = await page.request.get("/api/auth/get-session");
    expect((await stillSignedIn.json()).session.id).toBe(session.id);
  } finally {
    await db.query('DELETE FROM "Session" WHERE id = $1', [session.id]);
    await db.end();
  }
});
