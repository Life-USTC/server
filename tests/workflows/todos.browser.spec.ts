import { expect, test } from "@playwright/test";

test("create, edit and delete a todo through the workspace and verify saved state", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  const title = `Browser todo ${crypto.randomUUID()}`;
  const content =
    "**Linear algebra**\nCheck $x^2 + y^2 = 1$.\n\n<script>unsafe()</script>";
  await page.goto("/workspace/todos");
  await page.getByRole("button", { name: "Add Todo", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Description" }).fill(content);
  // Lose connectivity after editing, before the first formatter request.
  await page.context().setOffline(true);
  try {
    await dialog.getByRole("tab", { name: "Preview" }).click();
    await expect(dialog.getByText(content, { exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Retry" })).toBeVisible();
    await expect(dialog.locator("script")).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
  }
  await dialog.getByRole("button", { name: "Retry" }).click();
  await expect(dialog.getByRole("strong")).toHaveText("Linear algebra");
  await expect(dialog.locator(".katex")).toBeVisible();
  await expect(dialog.locator("script")).toHaveCount(0);
  await page.getByRole("button", { name: "Create Todo", exact: true }).click();
  await expect(
    page.getByRole("button", { name: title, exact: true }),
  ).toBeVisible();
  const stored = await (await page.request.get("/api/workspace/todos")).json();
  const todo = stored.todos.find(
    (item: { title: string }) => item.title === title,
  );
  expect(todo).toMatchObject({ title, content, completed: false });

  await page.getByRole("button", { name: title, exact: true }).click();
  await expect(dialog.getByRole("strong")).toHaveText("Linear algebra");
  await expect(dialog.locator(".katex")).toBeVisible();
  await expect(dialog.locator("script")).toHaveCount(0);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Edit Todo", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Title", { exact: true })
    .fill(`${title} edited`);
  const save = dialog.getByRole("button", {
    name: "Save Changes",
    exact: true,
  });
  await page.context().setOffline(true);
  try {
    await save.click();
    await expect(dialog.getByRole("alert")).toHaveText("Failed to save");
    await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(
      `${title} edited`,
    );
  } finally {
    await page.context().setOffline(false);
  }
  await save.click();
  await expect(
    page.getByRole("button", { name: `${title} edited`, exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: `${title} edited`, exact: true }),
  ).toBeVisible();
  expect(
    (await (await page.request.get("/api/workspace/todos")).json()).todos,
  ).toContainEqual(
    expect.objectContaining({ id: todo.id, content, title: `${title} edited` }),
  );

  await page
    .getByRole("button", { name: `${title} edited`, exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete todo", exact: true })
    .click();
  const confirmation = page.getByRole("alertdialog", {
    name: "Delete this todo?",
  });
  await page.context().setOffline(true);
  try {
    await confirmation
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(confirmation.getByRole("alert")).toContainText(
      "Couldn’t confirm deletion",
    );
    await expect(confirmation).toContainText(`${title} edited`);
  } finally {
    await page.context().setOffline(false);
  }
  expect(
    (await (await page.request.get("/api/workspace/todos")).json()).todos,
  ).toContainEqual(expect.objectContaining({ id: todo.id }));

  const deleted = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      new URL(response.url()).pathname === `/api/workspace/todos/${todo.id}`,
  );
  await confirmation.getByRole("button", { name: "Try again" }).click();
  expect((await deleted).status()).toBe(200);
  await expect(confirmation).toBeHidden();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: `${title} edited`, exact: true }),
  ).toHaveCount(0);
  expect(
    (await (await page.request.get("/api/workspace/todos")).json()).todos,
  ).not.toContainEqual(expect.objectContaining({ id: todo.id }));
  await page.reload();
  await expect(page.getByRole("button", { name: "Add Todo" })).toBeEnabled();
  await expect(
    page.getByRole("button", { name: `${title} edited`, exact: true }),
  ).toHaveCount(0);
});
