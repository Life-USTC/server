import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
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

test("delete a freshly signed-in account and keep an anonymized success audit", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const userId = crypto.randomUUID();
  const email = `${userId}@debug.local`;
  const password = crypto.randomUUID();
  const sessionPath = "/api/auth/get-session";
  const sessionIds: string[] = [];
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const username = `del${userId.replaceAll("-", "").slice(0, 17)}`;
    await db.query(
      `WITH actor AS (
         INSERT INTO "User" (id, name, username, email, "emailVerified", "updatedAt")
         VALUES ($1, 'Deletion fixture', $2, $3, true, now())
         RETURNING id
       )
       INSERT INTO "Account" (id, "userId", type, provider, issuer, "providerAccountId", "updatedAt", password)
       SELECT id, id, 'credential', 'credential', 'local:credential', id, now(), $4 FROM actor`,
      [userId, username, email, await hashPassword(password)],
    );
    for (const client of [page.request, request]) {
      await expect(
        await client.post("/api/auth/sign-in/email", {
          data: { email, password },
        }),
      ).toBeOK();
      const response = await client.get(sessionPath);
      await expect(response).toBeOK();
      const { session } = await response.json();
      expect(session.userId).toBe(userId);
      sessionIds.push(session.id);
    }
    // The restricted account-deletion function can cascade favorites and
    // notices without permission to read the owner's inbox.
    await db.query(
      `INSERT INTO "UserYoungSchoolOrganizerFavorite" ("userId","organizerId","sourceId",name)
       VALUES ($1, 'school:' || $1, $1, 'Saved organizer')`,
      [userId],
    );
    await db.query(
      `INSERT INTO "YoungNotification" (id,"userId",kind,title,body,"dedupeKey","schoolOrganizerSourceIds")
       VALUES ($1,$1,'organizer_digest','Upcoming','Saved organizer',$1,ARRAY[$1])`,
      [userId],
    );
    const [deletingSession, secondSession] = sessionIds;
    expect(deletingSession).not.toBe(secondSession);
    await db.query(
      `INSERT INTO "Upload"(id,key,filename,size,"userId","updatedAt")
       VALUES ($1,$1,'draft.txt',1,$1,now())`,
      [userId],
    );

    await page.goto("/account/settings/danger");
    await page
      .getByRole("main")
      .getByRole("button", { name: "Delete Account" })
      .click();
    const dialog = page.getByRole("alertdialog", {
      name: "Delete your Life@USTC account?",
    });
    await dialog.getByRole("textbox", { name: /Type DELETE/ }).fill("DELETE");
    // Stop account deletion after it locks the user. A second session must
    // wait for the account before touching files needed by the cascade.
    const waiting = async () =>
      (
        await db.query(`WITH RECURSIVE blocked(pid) AS (
        SELECT pg_backend_pid()
        UNION
        SELECT l.pid FROM blocked b JOIN pg_locks l ON b.pid=ANY(pg_blocking_pids(l.pid))
        WHERE NOT l.granted
      ) SELECT count(*)::int-1 AS n FROM blocked`)
      ).rows[0].n;
    await db.query('BEGIN; LOCK TABLE "AuditLog" IN SHARE MODE');
    const deleting = dialog
      .getByRole("button", { name: "Delete Account" })
      .click();
    await expect.poll(waiting).toBe(1);
    const posting = request.post("/api/community/comments", {
      data: {
        targetType: "section",
        sectionJwId: 9902001,
        body: userId,
        attachmentIds: [userId],
      },
    });
    await expect.poll(waiting).toBe(2);
    await db.query("COMMIT");
    await deleting;
    expect((await posting).status()).toBe(403);
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByRole("main")).toBeVisible();
    expect(await (await page.request.get(sessionPath)).json()).toBeNull();
    expect(await (await request.get(sessionPath)).json()).toBeNull();

    const stored = await db.query(
      `SELECT EXISTS (SELECT 1 FROM "User" WHERE id = $1) AS "hasUser",
              EXISTS (SELECT 1 FROM "Account" WHERE "userId" = $1) AS "hasCredential",
              EXISTS (SELECT 1 FROM "Session" WHERE "userId" = $1) AS "hasSession",
              EXISTS (SELECT 1 FROM "Upload" WHERE id = $1) AS "hasFile",
              EXISTS (SELECT 1 FROM "UserYoungSchoolOrganizerFavorite" WHERE "userId" = $1) AS "hasFavorite",
              EXISTS (SELECT 1 FROM "YoungNotification" WHERE "userId" = $1) AS "hasDigest",
              EXISTS (SELECT 1 FROM "Comment" WHERE body = $1) AS "hasPost",
              EXISTS (SELECT 1 FROM "AuditLog" WHERE "sessionId" = $2 AND action='comment_create') AS "hasPostAudit"`,
      [userId, secondSession],
    );
    expect(stored.rows).toEqual([
      {
        hasUser: false,
        hasCredential: false,
        hasSession: false,
        hasFile: false,
        hasFavorite: false,
        hasDigest: false,
        hasPost: false,
        hasPostAudit: false,
      },
    ]);
    const audit = await db.query(
      `SELECT outcome, channel, "userId", "subjectUserId", "targetId", "targetType", metadata
       FROM "AuditLog" WHERE action = 'account_delete' AND "sessionId" = $1`,
      [deletingSession],
    );
    expect(audit.rows).toEqual([
      {
        outcome: "success",
        channel: "web",
        userId: null,
        subjectUserId: null,
        targetId: null,
        targetType: "user",
        metadata: { selfService: true },
      },
    ]);
  } finally {
    try {
      await db.query("ROLLBACK");
      await db.query('DELETE FROM "Comment" WHERE body=$1', [userId]);
      await db.query(
        `DELETE FROM "AuditLog"
         WHERE "userId" = $1 OR "subjectUserId" = $1 OR "sessionId" = ANY($2::text[])`,
        [userId, sessionIds],
      );
      await db.query('DELETE FROM "User" WHERE id = $1', [userId]);
    } finally {
      await db.end();
    }
  }
});
