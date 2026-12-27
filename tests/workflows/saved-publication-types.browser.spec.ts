import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("saved news and notices have separate results and page counts", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const source = `saved-types-${randomUUID()}`;
  const email = "dev-user@debug.local";
  await db.connect();
  try {
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: { email, password: "dev-debug-password" },
      }),
    ).toBeOK();
    await db.query(
      `INSERT INTO "PublicationSource" (id, name, "organizationLevel", "updatedAt")
       VALUES ($1, $1, 'office', now())`,
      [source],
    );
    await db.query(
      `INSERT INTO "Publication" (id, "sourceId", "canonicalUrl", title,
          "publishedAt", "lastSeenAt", "publicationType", "updatedAt")
       SELECT $1 || '-' || n, $1, 'https://saved-types.example/' || $1 || '/' || n,
              CASE WHEN n = 0 THEN 'Saved story' ELSE 'Saved notice ' || n END,
              now(), now(), (CASE WHEN n = 0 THEN 'news' ELSE 'notice' END)::"PublicationType", now()
       FROM generate_series(0, 20) n`,
      [source],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"
         (id, "publicationId", title, "revisionHash", "observedAt", "publishedAt", "publicationType")
       SELECT id, id, title, repeat('a',64), now(), "publishedAt", "publicationType"
       FROM "Publication" WHERE "sourceId" = $1`,
      [source],
    );
    await db.query(
      'UPDATE "Publication" SET "currentRevisionId" = id WHERE "sourceId" = $1',
      [source],
    );
    for (let i = 0; i <= 20; i += 1) {
      await expect(
        await page.request.put(
          `/api/workspace/saved-items/publication/${source}-${i}`,
        ),
      ).toBeOK();
    }

    const news = "/news?list=saved";
    const notices = "/notices?list=saved";
    const main = page.getByRole("main");
    const records = main.locator("[data-record-id]");
    await page.goto(`${news}&search=${source}`);
    await expect(
      main.getByRole("heading", { level: 1, name: "News" }),
    ).toBeVisible();
    await expect(records).toHaveCount(1);
    await expect(records.first()).toContainText("Saved story");

    const response = await page.request.get(
      `${notices}&search=${source}&page=2`,
      {
        maxRedirects: 0,
      },
    );
    expect(response.status()).toBe(303);
    expect(response.headers().location).toBe(
      `${notices}&search=${source}&page=1`,
    );

    await page.goto(`${notices}&search=${source}`);
    await expect(
      main.getByRole("heading", { level: 1, name: "Notices" }),
    ).toBeVisible();
    await expect(records).toHaveCount(20);
    await expect(main.getByText("Saved story", { exact: true })).toHaveCount(0);
    const notice = new URL(
      (await records.first().getByRole("link").getAttribute("href")) ?? "",
      page.url(),
    );
    expect(notice.pathname).toMatch(/^\/notices\/[^/]+$/);
    expect(notice.searchParams.get("from")).toBe(`${notices}&search=${source}`);
    await main.locator("input[name=search]").fill("Saved story");
    await main.locator("form[role=search] button[type=submit]").click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === "/notices" &&
        url.searchParams.get("search") === "Saved story",
    );
    await expect(records).toHaveCount(0);

    await page.goto(`/search?list=saved&type=publication&q=${source}&page=2`);
    await expect(page).toHaveURL((url) => url.searchParams.get("page") === "2");
    await expect(records).toHaveCount(1);
  } finally {
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [source]);
    await db.end();
  }
});
