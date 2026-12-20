import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("news omits archived site labels without hiding an article or changing the archive", async ({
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
        await page.goto(`/news?source=teaching${suffix}`);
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
