import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test.describe("Chinese moderation", () => {
  test.use({ locale: "zh-CN" });

  test("shared descriptions keep the target and use one name throughout moderation", async ({
    page,
    isMobile,
  }) => {
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    const queue = "/admin/moderation?tab=descriptions";
    await page.goto(`${queue}&descriptionTarget=teacher`);
    await expect(
      page.getByRole("heading", { name: "简介", exact: true }),
    ).toBeVisible();
    if (!isMobile)
      await expect(
        page.getByRole("link", { name: "简介", exact: true }),
      ).toBeVisible();
    const manage = page
      .getByRole("button", { name: "管理简介", exact: true })
      .first();
    await manage.click();
    const dialog = page.getByRole("dialog", { name: "管理简介", exact: true });
    await expect(
      dialog.getByRole("link", { name: "打开目标" }),
    ).toHaveAttribute("href", /^\/catalog\/teachers\//);
    const field = dialog.getByRole("textbox", {
      name: "简介内容",
      exact: true,
    });
    const original = await field.inputValue();
    const save = dialog.getByRole("button", { name: "确认", exact: true });
    await field.fill("每周课后答疑。");
    await save.click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("status").filter({ hasText: /^简介已更新$/ }),
    ).toHaveCount(1);
    await manage.click();
    await expect(field).toHaveValue("每周课后答疑。");
    await field.fill(original);
    await save.click();
    await expect(dialog).toBeHidden();
    await page.goto(`${queue}&search=${crypto.randomUUID()}`);
    await expect(
      page
        .getByText("没有找到简介。", { exact: true })
        .filter({ visible: true }),
    ).toBeVisible();
  });
});

test("a moderator cancels, then deletes only the named homework once", async ({
  page,
}, testInfo) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const login = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  const id = crypto.randomUUID();
  const title = `Review $& ${id.slice(0, 8)}`;
  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "Homework" (id, title, "updatedAt", "sectionId")
       SELECT $1, $2, NOW(), id FROM "Section" WHERE "jwId" = 9902002`,
      [id, title],
    );
    await page.goto("/admin/moderation?tab=homeworks");
    const row = page
      .getByRole(testInfo.project.name === "mobile" ? "listitem" : "row")
      .filter({ hasText: title })
      .filter({ visible: true });
    const remove = row.getByRole("button", { name: "Delete", exact: true });
    const dialog = page.getByRole("alertdialog", { name: "Delete Homework" });
    await remove.click();
    await expect(dialog).toContainText(title);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(remove).toBeEnabled();
    await remove.click();

    // An open row lock keeps the real form request in flight.
    await db.query("BEGIN");
    try {
      await db.query("SET LOCAL idle_in_transaction_session_timeout = '8s'");
      const target = await db.query(
        'SELECT "deletedAt" FROM "Homework" WHERE id = $1 FOR UPDATE',
        [id],
      );
      expect(target.rows).toEqual([{ deletedAt: null }]);
      const submitted = page.waitForRequest(
        (request) =>
          request.method() === "POST" &&
          request.url().includes("?/deleteHomework"),
      );
      await dialog.getByRole("button", { name: "Delete", exact: true }).click();
      await submitted;
      await page.keyboard.press("Escape");
      await page.keyboard.press("Enter");
      await expect(dialog).toContainText(title);
      await expect(
        dialog.getByRole("button", { name: "Cancel" }),
      ).toBeDisabled();
      await expect(
        dialog.getByRole("button", { name: "Deleting…" }),
      ).toBeDisabled();
    } finally {
      await db.query("ROLLBACK");
    }
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("status").filter({ hasText: "Homework deleted" }),
    ).toHaveCount(1);
    await expect(row).toContainText("Deleted");
    await expect(remove).toHaveCount(0);
    const receipt = await db.query(
      `SELECT "userId" FROM "AuditLog" WHERE action = 'homework_delete' AND "targetId" = $1`,
      [id],
    );
    expect(receipt.rows).toEqual([{ userId: user.id }]);
  } finally {
    await db.query('DELETE FROM "Homework" WHERE id = $1', [id]);
    await db.end();
  }
});

test("an administrator can replace and lift a suspension without losing a profile edit", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const db = new Client({ connectionString });
  const id = crypto.randomUUID();
  const username = `reader${id.slice(0, 8)}`;
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "User" (id, name, email, username, "updatedAt")
       VALUES ($1, 'Sample reader', $2, $3, NOW())`,
      [id, `${username}@example.invalid`, username],
    );
    await page.goto(`/admin/users?search=${username}`);
    const editor = page.getByRole("dialog", { name: "Manage User" });
    await page.getByRole("button", { name: "Manage User" }).click();
    const nickname = editor.getByRole("textbox", { name: "Nickname" });
    await nickname.fill("Reader A");
    const reason = editor.getByRole("textbox", { name: "Reason" });
    await reason.fill("Initial review");
    await editor.getByRole("button", { name: "Suspend", exact: true }).click();
    await reason.fill("Follow-up");
    await editor.getByRole("button", { name: "Update suspension" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Sample reader");
    await dialog.getByRole("button", { name: "Update suspension" }).click();
    await expect(dialog).toBeHidden();
    await expect(nickname).toHaveValue("Reader A");
    const active = await db.query(
      'SELECT reason FROM "UserSuspension" WHERE "userId" = $1 AND "liftedAt" IS NULL',
      [id],
    );
    expect(active.rows).toEqual([{ reason: "Follow-up" }]);
    await editor.getByRole("button", { name: "Lift suspension" }).click();
    await expect(
      editor.getByRole("button", { name: "Suspend", exact: true }),
    ).toBeEnabled();
    await expect(nickname).toHaveValue("Reader A");

    await editor.getByRole("checkbox", { name: "Grant admin access" }).click();
    await editor.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toContainText("Sample reader");
    await dialog.getByRole("button", { name: "Confirm role change" }).click();
    await expect(editor).toBeHidden();
    await expect(page.getByRole("searchbox")).toHaveValue(username);
    await page.reload();
    await expect(page.getByRole("main")).toContainText("Reader A");
    expect(
      (await db.query('SELECT "isAdmin" FROM "User" WHERE id = $1', [id])).rows,
    ).toEqual([{ isAdmin: true }]);
  } finally {
    await db.query('DELETE FROM "User" WHERE id = $1', [id]);
    await db.end();
  }
});

test("a rejected self-demotion explains the reason in the active confirmation", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  await page.goto("/admin/users?search=dev-admin");
  await page.getByRole("button", { name: "Manage User" }).click();
  const editor = page.getByRole("dialog", { name: "Manage User" });
  await editor.getByRole("checkbox", { name: "Grant admin access" }).click();
  await editor.getByRole("button", { name: "Save changes" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Confirm role change" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Admins cannot remove their own admin role",
  );
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(editor).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Manage User" }).click();
  await expect(
    editor.getByRole("checkbox", { name: "Grant admin access" }),
  ).toBeChecked();
});

test("a profile edit preserves a role change made in another session and vice versa", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const login = "/api/auth/sign-in/email";
  const credentials = {
    data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
  };
  await expect(await page.request.post(login, credentials)).toBeOK();
  await expect(await request.post(login, credentials)).toBeOK();

  const id = crypto.randomUUID();
  const username = `viewer${id.slice(0, 8)}`;
  const path = `/api/admin/users/${id}`;
  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "User" (id, name, email, username, "updatedAt")
       VALUES ($1, 'Reviewer', $2, $3, NOW())`,
      [id, `${username}@example.invalid`, username],
    );
    await page.goto(`/admin/users?search=${username}`);
    const open = page.getByRole("button", { name: "Manage User" });
    const editor = page.getByRole("dialog", { name: "Manage User" });
    const nickname = editor.getByRole("textbox", { name: "Nickname" });
    const role = editor.getByRole("checkbox", { name: "Grant admin access" });
    const save = editor.getByRole("button", { name: "Save changes" });
    await open.click();
    await expect(role).not.toBeChecked();
    await nickname.fill("Editor");
    await expect(
      await request.patch(path, {
        data: { isAdmin: true, username: `${username}b` },
      }),
    ).toBeOK();
    await save.click();
    await expect(editor).toBeHidden();
    await open.click();
    await expect(role).toBeChecked();
    await expect(
      editor.getByRole("textbox", { name: "ID", exact: true }),
    ).toHaveValue(`${username}b`);

    await role.click();
    await save.click();
    await expect(
      await request.patch(path, { data: { name: "Newest name" } }),
    ).toBeOK();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Confirm role change" })
      .click();
    await expect(editor).toBeHidden();
    expect(
      (
        await db.query(
          'SELECT name, username, "isAdmin" FROM "User" WHERE id = $1',
          [id],
        )
      ).rows,
    ).toEqual([
      { name: "Newest name", username: `${username}b`, isAdmin: false },
    ]);
  } finally {
    await db.query('DELETE FROM "User" WHERE id = $1', [id]);
    await db.end();
  }
});

test("moderation excludes the entire selected Shanghai day without matching undated homework", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const db = new Client({ connectionString });
  await db.connect();
  const prefix = crypto.randomUUID().slice(0, 8);
  try {
    await db.query(
      `INSERT INTO "Homework"(id,title,"sectionId","updatedAt","submissionDueAt")
     SELECT $1||label, $1||' '||label, s.id, now(), due
     FROM "Section" s CROSS JOIN (VALUES
       ('before',timestamp '2026-12-12 15:59:59.999'),
       ('start', timestamp '2026-12-12 16:00:00'),
       ('end', timestamp '2026-12-13 15:59:59.999'),
       ('after',timestamp '2026-12-13 16:00:00'),
       ('undated',null)
     ) edges(label,due) WHERE s."jwId"=9902002`,
      [prefix],
    );
    const path = `/admin/moderation?tab=homeworks&content=${prefix}&dueAt=2026-12-13`;
    const main = page.getByRole("main");
    for (const [op, visible] of [
      ["ne", ["before", "after"]],
      ["eq", ["start", "end"]],
      ["between", []],
    ] as const) {
      await page.goto(`${path}&dueAtOp=${op}`);
      for (const id of visible)
        await expect(
          main
            .getByText(`${prefix} ${id}`, { exact: true })
            .filter({ visible: true }),
        ).toBeVisible();
      await expect(
        main.getByText(new RegExp(`^${prefix} `)).filter({ visible: true }),
      ).toHaveCount(visible.length);
    }
  } finally {
    await db.query('DELETE FROM "Homework" WHERE starts_with(id,$1)', [prefix]);
    await db.end();
  }
});

test("suspending a comment author confirms once while the queue refreshes", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const author = crypto.randomUUID();
  const comment = crypto.randomUUID();
  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "User"(id, name, email, "updatedAt") VALUES ($1, 'Author', $2, now())`,
      [author, `${author}@example.invalid`],
    );
    await db.query(
      `INSERT INTO "Comment"(id, body, "userId", "courseId", "updatedAt")
       SELECT $1, $2, $3, id, now() FROM "Course" LIMIT 1`,
      [comment, `Review ${comment}`, author],
    );
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    await page.goto(`/admin/moderation?search=${comment}`);
    await page.getByRole("button", { name: "Manage Comment" }).click();
    const dialog = page.getByRole("dialog");
    const suspend = dialog.getByRole("button", {
      name: "Suspend",
      exact: true,
    });
    // Keep the queue read pending after the suspension has committed.
    await db.query("BEGIN");
    try {
      await db.query('LOCK TABLE "Comment" IN ACCESS EXCLUSIVE MODE');
      await suspend.click();
      const notices = page.getByRole("region", { name: "Notifications" });
      await expect(notices.getByText("Suspended successfully")).toBeVisible();
      await expect(dialog).not.toContainText("Suspended successfully");
    } finally {
      await db.query("ROLLBACK");
    }
    await expect(suspend).toBeEnabled();
    const saved = await db.query(
      'SELECT id FROM "UserSuspension" WHERE "userId" = $1',
      [author],
    );
    expect(saved.rowCount).toBe(1);
  } finally {
    await db.query('DELETE FROM "Comment" WHERE id = $1', [comment]);
    await db.query('DELETE FROM "User" WHERE id = $1', [author]);
    await db.end();
  }
});
