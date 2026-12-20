import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

let db: Client;

test.beforeAll(async () => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  db = new Client({ connectionString });
  await db.connect();
});

test.afterAll(async () => {
  await db?.end();
});

test("manage a real comment attachment through rejection, retry and reload", async ({
  page,
}) => {
  const api = "/api/workspace/uploads";
  const request = page.request;
  const login = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  const before = await request.get(api);
  await expect(before).toBeOK();
  const { meta } = await before.json();
  const ref = crypto.randomUUID();
  const filename = `Lab-$&-$x$-[1]-${ref}.txt`;
  const renamed = `Notes-$&-${ref}.txt`;
  const buffer = Buffer.from("实验记录 • campus lab\n");
  const lift = 'DELETE FROM "UserSuspension" WHERE id = $1';
  let path: string | undefined;
  try {
    await page.goto("/catalog/teachers/1/comments");
    await page
      .getByRole("button", { name: "Post comment", exact: true })
      .click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Upload file" }).click();
    const completion = page.waitForResponse(
      (response) =>
        response.url().endsWith(`${api}/complete`) &&
        response.request().method() === "POST",
    );
    await (await chooser).setFiles({
      name: filename,
      mimeType: "text/plain",
      buffer,
    });
    const receipt = await completion;
    expect(receipt.status()).toBe(200);
    const { upload } = await receipt.json();
    path = `${api}/${upload.id}`;
    const download = `${path}/download`;
    const main = page.getByRole("main");
    await expect(
      page.getByRole("status").filter({ hasText: filename }),
    ).toBeVisible();
    await main.getByRole("tab", { name: "Preview" }).click();
    await expect(
      main
        .getByRole("tabpanel")
        .getByRole("link", { name: filename, exact: true }),
    ).toHaveAttribute("href", download);

    const list = `/workspace/uploads?filename=${ref}`;
    const response = await page.goto(list);
    expect(response?.headers()["cache-control"]).toBe("private, no-store");
    await expect(main.getByText(/Newest first/)).toBeVisible();
    await main
      .getByRole("button", { name: `Rename ${filename}`, exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Rename" });
    const input = dialog.getByRole("textbox", { name: "File" });
    const save = dialog.getByRole("button", { name: "Save" });
    await expect(save).toBeDisabled();
    await input.fill("  ");
    await expect(save).toBeDisabled();
    await input.fill("lab\tworksheet.txt");
    await expect(input).toHaveAccessibleDescription(/Remove tabs/);
    await expect(save).toBeDisabled();
    await input.fill(renamed);

    const suspend =
      'INSERT INTO "UserSuspension" (id, "userId") VALUES ($1, $2)';
    await db.query(suspend, [ref, user.id]);
    await save.click();
    await expect(dialog.getByRole("alert")).toContainText("couldn’t rename");
    await expect(input).toHaveValue(renamed);
    await expect(dialog.getByText(filename, { exact: true })).toBeVisible();
    await db.query(lift, [ref]);
    await save.click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("status").filter({ hasText: renamed }),
    ).toBeVisible();
    const updated = await request.get(download);
    await expect(updated).toBeOK();
    expect(updated.headers()["content-disposition"]).toContain(renamed);
    expect(await updated.body()).toEqual(buffer);
    await page.reload();
    expect(new URL(page.url()).searchParams.get("filename")).toBe(ref);

    await main
      .getByRole("button", { name: `Delete ${renamed}`, exact: true })
      .click();
    const confirm = page.getByRole("alertdialog", { name: "Delete" });
    await expect(confirm).toContainText(renamed);
    const remove = confirm.getByRole("button", { name: "Delete", exact: true });
    await db.query(suspend, [ref, user.id]);
    await remove.click();
    await expect(confirm.getByRole("alert")).toContainText("couldn’t delete");
    await db.query(lift, [ref]);
    expect(await (await request.get(download)).body()).toEqual(buffer);
    expect((await (await request.get(api)).json()).meta.usedBytes).toBe(
      meta.usedBytes + buffer.length,
    );
    await remove.click();
    await expect(confirm).toBeHidden();
    await expect(
      page.getByRole("status").filter({ hasText: `Deleted “${renamed}”` }),
    ).toBeVisible();
    await expect(main.getByText(renamed, { exact: true })).toHaveCount(0);
    await expect(
      main.getByText(/No uploads (yet|match)/).filter({ visible: true }),
    ).toBeVisible();
    expect((await request.get(download)).status()).toBe(404);
    expect((await (await request.get(api)).json()).meta.usedBytes).toBe(
      meta.usedBytes,
    );
    path = undefined;
  } finally {
    await db.query(lift, [ref]);
    if (path)
      expect([200, 404]).toContain((await request.delete(path)).status());
  }
});

test("filter before paging while preserving drafts and total storage", async ({
  page,
}) => {
  const root = "/workspace/uploads";
  const anonymous = await page.request.get(root, { maxRedirects: 0 });
  expect(anonymous.status()).toBe(303);
  expect(anonymous.headers().location).toContain(
    "/account/sign-in?callbackUrl=",
  );

  const login = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  const prefix = crypto.randomUUID();
  const scope = `uploads/${user.id}/${prefix}/`;
  const main = page.getByRole("main");
  const query = `filename=${prefix}&size=3&sizeOp=between&sizeMax=23&createdAt=2026-12-13`;
  const list = `${root}?${query}`;
  const files = main.getByRole("link", { name: /^Open / });
  try {
    await db.query(
      `INSERT INTO "UploadPending" (id, key, filename, size, "expiresAt", "attemptId", "updatedAt", "userId")
       VALUES ($1, $2, 'pending.txt', 50, now() + interval '1 hour', $1, now(), $3)`,
      [prefix, scope, user.id],
    );
    await page.goto(list);
    await expect(
      main
        .getByText("No uploads yet", { exact: true })
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(main.getByText(/^50 B of /)).toBeVisible();
    await db.query(
      `INSERT INTO "Upload" (id, key, filename, size, "createdAt", "updatedAt", "userId")
       SELECT $1 || i, $2 || i, $1 || '-' || i || '.txt', i,
              '2026-12-12 16:00:00'::timestamp + i * interval '1 second', now(), $3
       FROM generate_series(0,25) i`,
      [prefix, scope, user.id],
    );
    const all = await page.request.get("/api/workspace/uploads");
    await expect(all).toBeOK();
    expect(await all.json()).toMatchObject({
      pagination: { page: 1, total: 26, totalPages: 2 },
      meta: { usedBytes: 375 },
    });
    await page.reload();
    await expect(main.getByText(/^375 B of /)).toBeVisible();
    await expect(files).toHaveCount(20);
    await expect(files.first()).toHaveAccessibleName(`Open ${prefix}-23.txt`);
    const search = main.getByRole("searchbox", { name: "Search filenames" });
    await search.fill("next search");
    await main
      .getByRole("link", { name: "Load more" })
      .scrollIntoViewIfNeeded();
    await expect(files).toHaveCount(21);
    await expect(files.last()).toHaveAccessibleName(`Open ${prefix}-3.txt`);
    await expect(search).toHaveValue("next search");
    await search.press("Enter");
    await expect(
      main
        .getByText("No uploads match these conditions", { exact: true })
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(main.getByText(/^375 B of /)).toBeVisible();
    await main.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page).toHaveURL(root);
    await expect(files.first()).toHaveAccessibleName(`Open ${prefix}-25.txt`);
    await page.goto(`${list}&page=12`);
    expect(new URL(page.url()).searchParams.get("page")).toBe("2");
    await expect(files).toHaveCount(1);
    await expect(files.first()).toHaveAccessibleName(`Open ${prefix}-3.txt`);

    // Exclude the whole Shanghai day. Its first instant is inside, the
    // final millisecond of the previous day and the next midnight are out.
    await db.query(
      `INSERT INTO "Upload"(id,key,filename,size,"createdAt","updatedAt","userId")
       SELECT $1||label, $2||label, $1||'-'||label||'.txt', 0, at_utc, now(), $3
       FROM (VALUES
         ('earlier',timestamp '2026-12-12 15:59:59.999'),
         ('later',timestamp '2026-12-13 16:00:00')
       ) edges(label,at_utc)`,
      [prefix, scope, user.id],
    );
    await page.goto(
      `${root}?filename=${prefix}&createdAt=2026-12-13&createdAtOp=ne`,
    );
    await expect(files).toHaveCount(2);
    await expect(files.first()).toHaveAccessibleName(
      `Open ${prefix}-later.txt`,
    );
    await expect(files.last()).toHaveAccessibleName(
      `Open ${prefix}-earlier.txt`,
    );
    await expect(main.getByText(/^375 B of /)).toBeVisible();
  } finally {
    await db.query(
      'DELETE FROM "Upload" WHERE "userId" = $1 AND starts_with(key, $2)',
      [user.id, scope],
    );
    await db.query('DELETE FROM "UploadPending" WHERE id = $1', [prefix]);
  }
});
