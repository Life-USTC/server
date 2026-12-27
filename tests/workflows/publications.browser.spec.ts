import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("news and REST keep tied and undated rows on the same visible pages", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const source = `pages-${randomUUID()}`;
  const filters = `source=${source}&organizationLevel=office`;
  const apiFilters = filters + "&type=news";
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "PublicationSource" (id, name, "organizationLevel", "updatedAt")
       VALUES ($1, 'Page order', 'office', now())`,
      [source],
    );
    await db.query(
      `INSERT INTO "Publication" (id, "sourceId", "canonicalUrl", title,
          "publishedAt", "lastSeenAt", "publicationType", "updatedAt")
       SELECT $1 || n, $1, 'https://pages.example/' || n, 'Story ' || n,
              CASE WHEN n < 51 THEN DATE '2026-01-01' END,
              CASE WHEN n = 55 THEN DATE '2026-01-03' ELSE DATE '2026-01-02' END,
              'news', now()
       FROM generate_series(10, 55) n`,
      [source],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"
         (id, "publicationId", title, "revisionHash", "observedAt", "publishedAt", "publicationType", "isTombstone")
       SELECT id, id, title, repeat('c',64), now(), "publishedAt",
              (CASE WHEN title = 'Story 53' THEN 'other' ELSE 'notice' END)::"PublicationType",
              title = 'Story 30'
       FROM "Publication" WHERE "sourceId" = $1 AND title <> 'Story 20'`,
      [source],
    );
    await db.query(
      `UPDATE "Publication" SET "currentRevisionId" = id
       WHERE "sourceId" = $1 AND title <> 'Story 20'`,
      [source],
    );
    // 39 tied dates, then the most recently seen undated article, then three ties.
    const expected = [
      ...Array.from({ length: 41 }, (_, i) => i + 10).filter(
        (i) => i !== 20 && i !== 30,
      ),
      55,
      51,
      52,
      54,
    ];
    for (const number of [1, 2, 3]) {
      const ids = expected.slice(20 * (number - 1), 20 * number);
      const response = await request.get(
        `/api/publications?${apiFilters}&page=${number}`,
      );
      await expect(response).toBeOK();
      expect(await response.json()).toMatchObject({
        data: ids.map((id) => ({ id: source + id })),
        pagination: { page: number, pageSize: 20, total: 43, totalPages: 3 },
      });
      await page.goto(`/news?${filters}&page=${number}`);
      const stories = page.getByRole("heading", { name: /^Story / });
      await expect(stories).toHaveText(ids.map((id) => `Story ${id}`));
    }
    const sourceEntry = (href: string) =>
      page
        .locator(`[data-publication-source="${source}"]`)
        .or(
          page
            .getByRole("listitem")
            .filter({ has: page.locator(`a[href="${href}"]`) }),
        )
        .filter({ visible: true });
    await page.goto("/news/sources");
    const newsSource = sourceEntry(`/news?source=${source}`);
    await expect(newsSource).toContainText("43");
    await expect(newsSource).toContainText("2026-01-01");
    await expect(
      newsSource.getByRole("link", { name: "Page order" }),
    ).toHaveAttribute("href", `/news?source=${source}`);
    await page.goto("/news/sources?type=notice");
    await expect(page).toHaveURL("/notices/sources");
    const noticeSource = sourceEntry(`/notices?source=${source}`);
    await expect(noticeSource).toContainText("0");
    await expect(noticeSource).toContainText("Nothing published yet");
    await expect(
      noticeSource.getByRole("link", { name: "Page order" }),
    ).toHaveAttribute("href", `/notices?source=${source}`);
    const huge = "100000000000000000000";
    for (const [number, extra, last] of [
      ["5000", "", "3"],
      ["5001", "", "3"],
      [huge, "", "3"],
      [huge, "&fold=1", "3"],
      [huge, "&keyword=missing", "1"],
    ]) {
      const target = `/news?${filters}${extra}&page=`;
      const overflow = await request.get(target + number, { maxRedirects: 0 });
      expect(overflow.status()).toBe(307);
      expect(overflow.headers().location).toBe(target + last);
    }

    // With no changes to the publication pointers or source counts, hide
    // one dated and one undated revision. Both ends must move immediately.
    await db.query(
      `UPDATE "PublicationRevision" SET "isTombstone" = true
       WHERE id IN ($1, $2)`,
      [source + 10, source + 55],
    );
    const visible = expected.filter((id) => id !== 10 && id !== 55);
    for (const [size, number] of [
      [1, 1],
      [1, 41],
      [7, 3],
      [7, 4],
      [7, 6],
      [41, 1],
      [50, 1],
      [50, 2],
    ]) {
      const result = await request.get(
        `/api/publications?${apiFilters}&pageSize=${size}&page=${number}`,
      );
      await expect(result).toBeOK();
      const { data, pagination } = await result.json();
      const ids = visible.slice((number - 1) * size, number * size);
      expect(data.map(({ id }: { id: string }) => id)).toEqual(
        ids.map((id) => source + id),
      );
      expect(pagination).toEqual({
        page: number,
        pageSize: size,
        total: visible.length,
        totalPages: Math.ceil(visible.length / size),
      });
    }
  } finally {
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [source]);
    await db.end();
  }
});

test("notices omit archived site labels without hiding a notice or changing the archive", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const site = "中国科学技术大学教务处主页";
  const label = {
    id: randomUUID(),
    title: "冬季课程试听安排",
    summary: site,
    category: "冬季课程试听安排",
  };
  const notice = {
    id: randomUUID(),
    title: "冬季课程报名提醒",
    summary: `${site}将于周五晚暂停服务。`,
    category: "选课",
  };
  const articles = [label, notice];
  await db.connect();
  try {
    // Use a real source ID because the archived label is specific to its publisher.
    const inserted = await db.query(
      `INSERT INTO "PublicationSource" (id, name, "updatedAt")
       VALUES ('teaching', '教务处', now()) ON CONFLICT DO NOTHING`,
    );
    try {
      for (const { id, title, summary, category } of articles) {
        await db.query(
          `INSERT INTO "Publication" (id, "sourceId", "canonicalUrl", title, summary, "publicationType", "updatedAt")
           VALUES ($1, 'teaching', $2, $3, $4, 'notice', now())`,
          [id, `https://archive.example/${id}`, title, summary],
        );
        await db.query(
          `INSERT INTO "PublicationRevision" (id, "publicationId", title, summary, category, "revisionHash", "observedAt", "publicationType")
           VALUES ($1, $1, $2, $3, $4, repeat('a',64), now(), 'notice')`,
          [id, title, summary, category],
        );
        await db.query(
          'UPDATE "Publication" SET "currentRevisionId" = $1 WHERE id = $1',
          [id],
        );
      }

      const main = page.getByRole("main");
      for (const suffix of ["", "&fold=1", "&query=冬季课程"]) {
        await page.goto(`/notices?source=teaching${suffix}`);
        await expect(
          main.getByRole("heading", { name: label.title }),
        ).toBeVisible();
        await expect(main.getByText(site, { exact: true })).toHaveCount(0);
        await expect(
          main.getByText(notice.summary, { exact: true }),
        ).toBeVisible();
      }

      const results = new URL(page.url());
      await main.getByRole("link", { name: label.title, exact: true }).click();
      await expect(
        main.getByRole("heading", { level: 1, name: label.title }),
      ).toBeVisible();
      expect(new URL(page.url()).searchParams.get("from")).toBe(
        results.pathname + results.search,
      );
      const back = main.getByRole("link", { name: /^Back to results/ });
      await expect(back).toHaveCount(0);
      const content = main.locator("[data-shell-scroll-container]");
      await expect(content.getByText(label.title, { exact: true })).toHaveCount(
        1,
      );
      await expect(main).not.toContainText(site);
      const response = await request.get(`/api/publications/${label.id}`);
      await expect(response).toBeOK();
      const archive = await response.json();
      expect(archive.revision).toMatchObject(label);
      expect(archive.source.id).toBe("teaching");
      for (const selector of [
        'meta[name="description"]',
        'meta[property="og:description"]',
        'meta[name="twitter:description"]',
      ]) {
        await expect(page.locator(selector)).toHaveAttribute(
          "content",
          `Notice · ${archive.source.name}`,
        );
      }
      await page.reload();
      await expect(
        main.getByRole("heading", { level: 1, name: label.title }),
      ).toBeVisible();
      await expect(back).toHaveCount(0);
      await page.goBack();
      await expect(page).toHaveURL(results.href);
      await expect(
        main.getByRole("heading", { name: label.title }),
      ).toBeVisible();
      await page.goto(`/news/${notice.id}`);
      await expect(page).toHaveURL(`/notices/${notice.id}`);
      await expect(
        main.getByText(`Summary: ${notice.summary}`, { exact: true }),
      ).toBeVisible();
      await expect(
        main.getByText(notice.category, { exact: true }),
      ).toBeVisible();
      await expect(
        page.locator('meta[property="og:description"]'),
      ).toHaveAttribute("content", notice.summary);
    } finally {
      await db.query('DELETE FROM "Publication" WHERE id = ANY($1::text[])', [
        articles.map((article) => article.id),
      ]);
      if (inserted.rowCount)
        await db.query(
          `DELETE FROM "PublicationSource" WHERE id='teaching' AND NOT EXISTS (SELECT 1 FROM "Publication" WHERE "sourceId"='teaching')`,
        );
    }
  } finally {
    await db.end();
  }
});

test("an article can open an editable todo without saving on cancel", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const id = randomUUID();
  await db.connect();
  try {
    await db.query(
      'INSERT INTO "PublicationSource" (id,name,"updatedAt") VALUES ($1,$1,now())',
      [id],
    );
    await db.query(
      `INSERT INTO "Publication" (id,"sourceId","canonicalUrl",title,"publicationType","updatedAt") VALUES ($1,$1,$2,$1,'notice',now())`,
      [id, "https://example.org/" + id],
    );
    await db.query(
      `INSERT INTO "PublicationRevision" (id,"publicationId",title,"revisionHash","observedAt","publicationType") VALUES ($1,$1,$1,repeat('a',64),now(),'notice')`,
      [id],
    );
    await db.query(
      'UPDATE "Publication" SET "currentRevisionId"=id WHERE id=$1',
      [id],
    );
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
    await page.goto("/news/" + id);
    await page.getByRole("button", { name: "Add to todos" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(id);
    await expect(dialog.locator('[name="content"]')).toHaveValue(
      new RegExp("/notices/" + id),
    );
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", { name: id })).toHaveCount(0);
    await page.goto("/news/" + id);
    await page.getByRole("button", { name: "Add to todos" }).click();
    await dialog
      .getByRole("button", { name: "Create Todo", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: id, exact: true }),
    ).toBeVisible();
    const existing = (
      await (await page.request.get("/api/workspace/todos")).json()
    ).todos.find((item: { title: string }) => item.title === id);
    try {
      await page.goto("/news/" + id);
      await page.getByRole("button", { name: "Add to todos" }).click();
      await expect(
        dialog.getByRole("alert").filter({ hasText: "already exists" }),
      ).toBeVisible();
    } finally {
      await expect(
        await page.request.delete("/api/workspace/todos/" + existing.id),
      ).toBeOK();
    }
  } finally {
    await db.query('DELETE FROM "Publication" WHERE id=$1', [id]);
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [id]);
    await db.end();
  }
});
