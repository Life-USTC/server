import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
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
});

test("create, edit and delete a todo through the workspace and verify saved state", async ({
  page,
}) => {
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
  await page.context().setOffline(true);
  const complete = dialog.getByRole("button", { name: "Mark as complete" });
  try {
    await complete.click();
    await expect(dialog.getByRole("alert")).toHaveText("Failed to save");
    await expect(complete).toBeEnabled();
  } finally {
    await page.context().setOffline(false);
  }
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
  await page.setViewportSize({ width: 640, height: 320 });
  await page.context().setOffline(true);
  try {
    await save.click();
    await expect(dialog.getByRole("alert")).toHaveText(
      "Couldn’t confirm the save. Check your list before trying again.",
    );
    const draft = dialog.getByLabel("Title", { exact: true });
    await expect(draft).toHaveValue(`${title} edited`);
    await draft.focus();
    await expect(draft).toBeInViewport({ ratio: 1 });
    await draft.press("Tab");
    const priority = dialog.getByRole("combobox", { name: "Priority" });
    await expect(priority).toBeFocused();
    await expect(priority).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("alert")).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport({ ratio: 1 });
  } finally {
    await page.context().setOffline(false);
  }
  await save.click();
  await expect(
    page.getByRole("button", { name: `${title} edited`, exact: true }),
  ).toBeFocused();
  await page.reload();
  await expect(
    page.getByRole("button", { name: `${title} edited`, exact: true }),
  ).toBeVisible();
  expect(
    (await (await page.request.get("/api/workspace/todos")).json()).todos,
  ).toContainEqual(
    expect.objectContaining({ id: todo.id, content, title: `${title} edited` }),
  );

  const search = page.getByRole("searchbox", { name: "Search titles" });
  await search.fill("edited");
  await search.press("Enter");
  await page
    .getByRole("button", { name: `${title} edited`, exact: true })
    .press("Enter");
  await dialog
    .getByRole("button", { name: "Edit Todo", exact: true })
    .press("Enter");
  await dialog.getByLabel("Title", { exact: true }).fill(title);
  await save.press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("edited");
  await expect(
    page.getByRole("button", { name: title, exact: true }),
  ).toHaveCount(0);
  await search.fill("");
  await search.press("Enter");
  await page.getByRole("button", { name: title, exact: true }).press("Enter");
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
    await expect(confirmation).toContainText(title);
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
    page.getByRole("button", { name: title, exact: true }),
  ).toHaveCount(0);
  expect(
    (await (await page.request.get("/api/workspace/todos")).json()).todos,
  ).not.toContainEqual(expect.objectContaining({ id: todo.id }));
  expect(await page.pageErrors()).toEqual([]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Add Todo" })).toBeEnabled();
  await expect(
    page.getByRole("button", { name: title, exact: true }),
  ).toHaveCount(0);
});

test("renaming a todo preserves another client's edits and exact deadline", async ({
  page,
}) => {
  const title = `Follow up ${crypto.randomUUID()}`;
  const api = "/api/workspace/todos";
  const created = await page.request.post(api, {
    data: {
      title,
      priority: "low",
      content: "Original notes",
      dueAt: "2027-03-08T17:12:59+08:00",
    },
  });
  await expect(created).toBeOK();
  const { id } = await created.json();
  try {
    await page.goto(`/workspace/todos#todo=${id}`);
    const dialog = page.getByRole("dialog");
    const edit = dialog.getByRole("button", { name: "Edit Todo", exact: true });
    const save = dialog.getByRole("button", { name: "Save Changes" });
    const name = dialog.getByLabel("Title", { exact: true });
    await edit.click();
    await expect(save).toBeDisabled();
    await name.fill("Temporary");
    await expect(save).toBeEnabled();
    await name.fill(` ${title} `);
    await expect(save).toBeDisabled();
    await name.fill(title);
    await expect(save).toBeDisabled();

    const latest = {
      priority: "high",
      content: "Revised notes",
      dueAt: "2027-03-09T15:35:53+08:00",
    };
    await expect(
      await page.request.patch(`${api}/${id}`, { data: latest }),
    ).toBeOK();
    const renamed = `${title} tomorrow`;
    await name.fill(renamed);
    await save.click();
    await expect(dialog).toBeHidden();
    expect((await (await page.request.get(api)).json()).todos).toContainEqual(
      expect.objectContaining({ id, title: renamed, ...latest }),
    );

    await page.getByRole("button", { name: renamed, exact: true }).click();
    await edit.click();
    const notes = dialog.getByRole("textbox", { name: "Description" });
    await expect(notes).toHaveValue(latest.content);
    await notes.clear();
    await save.click();
    await expect(dialog).toBeHidden();
    expect((await (await page.request.get(api)).json()).todos).toContainEqual(
      expect.objectContaining({ id, title: renamed, ...latest, content: null }),
    );
  } finally {
    await expect(await page.request.delete(`${api}/${id}`)).toBeOK();
  }
});

test("a todo can preview prose before math and retry the first formula offline", async ({
  page,
}) => {
  await page.goto("/workspace/todos");
  await page.getByRole("button", { name: "Add Todo", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const editor = dialog.getByRole("textbox", { name: "Description" });
  const preview = dialog.getByRole("tab", { name: "Preview" });
  const write = dialog.getByRole("tab", { name: "Write" });

  await editor.fill("**Read**\nPrice: $5\n\n`$variable$`");
  await preview.click();
  await expect(dialog.getByRole("strong")).toHaveText("Read");
  await expect(dialog.locator("br")).toHaveCount(1);
  await expect(dialog.locator("code")).toHaveText("$variable$");
  await expect(dialog.locator(".katex")).toHaveCount(0);

  const content = "Check $x^2$.\n\n$$\ny = 2\n$$\n\n~~~math\nz^3\n~~~";
  await write.click();
  await editor.fill(content);
  const retry = dialog.getByRole("button", { name: "Retry" });
  await page.context().setOffline(true);
  try {
    await preview.click();
    await expect(retry).toBeVisible();
    await expect(dialog.getByText(content, { exact: true })).toBeVisible();
  } finally {
    await page.context().setOffline(false);
  }
  await retry.click();
  await expect(dialog.locator(".katex")).toHaveCount(3);
  await expect(dialog.locator(".katex-display")).toHaveCount(2);
  await write.click();
  await expect(editor).toHaveValue(content);
});

test("calendar and search open the right todo when titles repeat or a task is complete", async ({
  page,
}) => {
  const title = `Lab report ${Date.now()}`;
  const api = "/api/workspace/todos";
  const ids: string[] = [];
  try {
    for (const [content, dueAt] of [
      ["Review results", "2026-04-28T10:15:00+08:00"],
      ["Send the signed copy", "2026-04-28T21:35:00+08:00"],
    ]) {
      const response = await page.request.post(api, {
        data: { title, content, dueAt },
      });
      await expect(response).toBeOK();
      ids.push((await response.json()).id);
    }
    const [first, second] = ids;
    const day = "/workspace/calendar?calendarDay=2026-04-28&calendarView=day";
    const dialog = page.getByRole("dialog", { name: title });
    await page.goto(day);
    await page
      .getByRole("main")
      .getByRole("link")
      .filter({ hasText: title })
      .filter({ hasText: "21:35" })
      .press("Enter");
    await expect(page).toHaveURL(`/workspace/todos#todo=${second}`);
    await expect(dialog).toContainText("Send the signed copy");
    await page.goBack();
    await expect(page).toHaveURL(day);
    await page.goForward();
    await expect(dialog).toContainText("Send the signed copy");

    await expect(
      await page.request.patch(`${api}/${first}`, {
        data: { completed: true },
      }),
    ).toBeOK();
    await page.goto(`/search?q=${encodeURIComponent(title)}`);
    const results = page.getByRole("option").filter({ hasText: title });
    await expect(results).toHaveCount(2);
    const done = results.filter({ hasText: "Completed" });
    await expect(done).toContainText("10:15");
    await done.press("Enter");
    const link = `/workspace/todos#todo=${first}`;
    await expect(page).toHaveURL(link);
    await expect(dialog).toContainText("Review results");
    await page.reload();
    await expect(dialog).toContainText("Review results");
    await expect(dialog).not.toContainText("Overdue");
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("searchbox", { name: "Search titles" }),
    ).toBeFocused();

    await expect(await page.request.delete(`${api}/${first}`)).toBeOK();
    ids.shift();
    await page.goto(link);
    await page.reload();
    await expect(
      page.getByText("This todo is unavailable.", { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Back to todos" }).click();
    await expect(page).toHaveURL("/workspace/todos");
    await expect(
      page.getByRole("button", { name: title, exact: true }),
    ).toBeVisible();
  } finally {
    for (const id of ids)
      await expect(await page.request.delete(`${api}/${id}`)).toBeOK();
  }
});
