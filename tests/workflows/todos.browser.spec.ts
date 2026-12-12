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
  await page.goto("/workspace/todos");
  await page.getByRole("button", { name: "Add Todo", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Create Todo", exact: true }).click();
  await expect(
    page.getByRole("button", { name: title, exact: true }),
  ).toBeVisible();
  const stored = await (await page.request.get("/api/workspace/todos")).json();
  const todo = stored.todos.find(
    (item: { title: string }) => item.title === title,
  );
  expect(todo).toMatchObject({ title, completed: false });

  await page.getByRole("button", { name: title, exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Edit Todo", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Title", { exact: true })
    .fill(`${title} edited`);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save Changes", exact: true })
    .click();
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
    expect.objectContaining({ id: todo.id, title: `${title} edited` }),
  );

  await page
    .getByRole("button", { name: `${title} edited`, exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete todo", exact: true })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: `${title} edited`, exact: true }),
  ).toHaveCount(0);
  expect(
    (await (await page.request.get("/api/workspace/todos")).json()).todos,
  ).not.toContainEqual(expect.objectContaining({ id: todo.id }));
});
