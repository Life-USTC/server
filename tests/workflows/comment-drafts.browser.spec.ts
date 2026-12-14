import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("replying from a restored account keeps a separate comment and its attachment", async ({
  page,
  request,
  isMobile,
}) => {
  const owner = {
    email: "dev-user@debug.local",
    password: "dev-debug-password",
  };
  const reference = crypto.randomUUID();
  const question = `What time is the tutorial? ${reference}`;
  const reply = "Wednesday at 10.";
  const filename = `handout-${reference}.txt`;
  const comments = "/api/community/comments";
  await expect(
    await request.post("/api/auth/sign-in/email", { data: owner }),
  ).toBeOK();
  const original = await request.post(comments, {
    data: { targetType: "teacher", targetId: 1, body: question },
  });
  await expect(original).toBeOK();
  const { id } = await original.json();
  const thread = `${comments}/${id}`;
  let uploadId: string | undefined;
  let replyId: string | undefined;
  try {
    await expect(
      await page.request.post("/api/auth/sign-in/email", { data: owner }),
    ).toBeOK();
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: "en-us" },
      }),
    ).toBeOK();
    if (isMobile) await page.setViewportSize({ width: 390, height: 819 });
    await page.goto(`/catalog/teachers/1/comments#comment-${id}`);
    if (isMobile)
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
    const post = page.getByRole("button", {
      name: "Post comment",
      exact: true,
    });
    await post.click();
    const root = page.getByRole("textbox", { name: "Comment body" });
    await expect(root).toBeFocused();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(post).toBeFocused();
    await post.press("Enter");
    const note = "I took notes on the first lecture.";
    await root.fill(note);
    async function attach() {
      const chooser = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: "Upload file" }).click();
      await (await chooser).setFiles({
        name: filename,
        mimeType: "text/plain",
        buffer: Buffer.from("Lecture notes"),
      });
    }

    const release = Promise.withResolvers<void>();
    const reservation = page.waitForRequest("**/api/workspace/uploads");
    await page.route(
      "**/api/workspace/uploads",
      async (route) => {
        await release.promise;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await attach();
      await reservation;
      await expect(post).toBeDisabled();
      await page.getByRole("button", { name: "Stop upload" }).click();
      await expect(root).toHaveValue(note);
      await expect(post).toBeEnabled();
    } finally {
      release.resolve();
    }

    const done = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/workspace/uploads/complete") &&
        r.request().method() === "POST",
    );
    await attach();
    const receipt = await done;
    expect(receipt.status()).toBe(200);
    uploadId = (await receipt.json()).upload.id;
    await expect(root).toHaveValue(/\/download\)/);
    const draft = await root.inputValue();
    const item = page.getByRole("article").filter({ hasText: question });
    await item.getByRole("button", { name: "Reply", exact: true }).click();
    const field = item.getByRole("textbox", { name: "Reply body" });
    await expect(field).toBeFocused();
    await field.fill(reply);
    const send = item
      .getByRole("button", { name: "Reply", exact: true })
      .last();
    const message = item.getByRole("alert");
    await page.context().setOffline(true);
    try {
      await send.click();
      await expect(message).toContainText("Check the discussion");
      await expect(field).toHaveValue(reply);
    } finally {
      await page.context().setOffline(false);
    }
    await expect(
      await page.request.post("/api/auth/sign-out", { data: {} }),
    ).toBeOK();
    await send.click();
    await expect(message).toContainText("Signed out.");
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    await send.click();
    await expect(message).toContainText("Account changed.");
    await expect(message).toBeInViewport({ ratio: 1 });
    await expect(send).toBeFocused();
    await expect(field).toHaveValue(reply);
    const before = await request.get(thread);
    await expect(before).toBeOK();
    expect((await before.json()).thread).toMatchObject([{ id, replies: [] }]);

    await expect(
      await page.request.post("/api/auth/sign-in/email", { data: owner }),
    ).toBeOK();
    const posted = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === comments &&
        r.request().method() === "POST",
    );
    await field.press("Control+Enter");
    const response = await posted;
    expect(response.status()).toBe(201);
    replyId = (await response.json()).id;
    await expect(page.getByText(reply, { exact: true })).toBeVisible();
    const saved = await request.get(thread);
    await expect(saved).toBeOK();
    expect((await saved.json()).thread).toMatchObject([
      {
        id,
        replies: [
          {
            id: replyId,
            parentId: id,
            isAuthor: true,
            body: reply,
            attachments: [],
          },
        ],
      },
    ]);
    await expect(root).toHaveValue(draft);
    await expect(
      page.getByRole("button", { name: "Remove attachment" }),
    ).toBeVisible();
  } finally {
    if (replyId)
      await expect(await request.delete(`${comments}/${replyId}`)).toBeOK();
    await expect(await request.delete(thread)).toBeOK();
    if (uploadId)
      await expect(
        await request.delete(`/api/workspace/uploads/${uploadId}`),
      ).toBeOK();
  }
});

test("opening a course page keeps the reply draft on a section's linked thread", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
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
  const db = new Client({ connectionString });
  const prefix = crypto.randomUUID();
  const question = `${prefix}-25`;
  await db.connect();
  try {
    // Open a course thread beyond the first twenty roots before loading that
    // course's separate discussion on the section page.
    const seeded = await db.query(
      `INSERT INTO "Comment" (id, "rootId", body, "userId", "createdAt", "updatedAt", "courseId")
       SELECT $1 || '-' || i, $1 || '-' || i, 'Tutorial question ' || i, $2,
              now() - (25 - i) * interval '1 second', now(), s."courseId"
       FROM "Section" s CROSS JOIN generate_series(1, 25) AS i WHERE s."jwId" = 9902002`,
      [prefix, user.id],
    );
    expect(seeded.rowCount).toBe(25);
    await page.goto(`/catalog/sections/9902002#comment-${question}`);
    const discussion = page.locator("#comments");
    const thread = discussion.locator(`#comment-${question}`);
    await thread.getByRole("button", { name: "Reply", exact: true }).click();
    const reply = thread.getByRole("textbox", { name: "Reply body" });
    const text = "Can we meet on Tuesday?";
    await reply.fill(text);
    const more = discussion.getByRole("button", {
      name: "Course: Load more comments",
    });
    await discussion
      .getByRole("button", { name: "Course: Load comments", exact: true })
      .click();
    await expect(more).toBeVisible();
    await expect(reply).toBeVisible();
    await expect(reply).toHaveValue(text);
    await more.click();
    await expect(discussion.locator(`#comment-${prefix}-24`)).toBeVisible();
    await expect(thread).toHaveCount(1);
    await expect(reply).toHaveValue(text);
  } finally {
    try {
      await db.query('DELETE FROM "Comment" WHERE "userId"=$1 AND id LIKE $2', [
        user.id,
        `${prefix}-%`,
      ]);
    } finally {
      await db.end();
    }
  }
});
