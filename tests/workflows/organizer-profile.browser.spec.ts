import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("organizer links use reviewed identities and only current public stories", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const key = randomUUID();
  const school = "fixture-young-sponsor";
  const profile = `/catalog/young-organizers/school%3A${school}`;
  const main = page.getByRole("main");
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "PublicationSource" (id,name,aliases,"updatedAt")
      VALUES ($1,'Society newsroom',ARRAY['Organizer A','Program Sponsor'],now()),
      ($1||'-direct','Program Sponsor','{}',now()),
      ($1||'-excluded','Organizer A','{}',now())`,
      [key],
    );
    await db.query(
      `INSERT INTO "YoungPublicationLink" VALUES ($1||'-excluded',NULL,'different organization')`,
      [key],
    );
    await db.query(`INSERT INTO "CampusPlace" VALUES ($1,'Library')`, [key]);
    await db.query(
      `INSERT INTO "YoungOrganizationPlace" VALUES ($1,$2,'West wing','verified')`,
      [school, key],
    );
    await db.query(
      `INSERT INTO "Publication" (id,"sourceId","canonicalUrl",title,"publishedAt","lastSeenAt","publicationType","updatedAt")
      SELECT $1||suffix,$1||publisher,'https://example.org/'||$1||suffix,title,now(),now(),'news',now()
      FROM (VALUES ('','', 'Society meeting'),('-hidden','','Removed story'),('-direct','-direct','Public report'),('-excluded','-excluded','Other group')) x(suffix,publisher,title)`,
      [key],
    );
    await db.query(
      `INSERT INTO "PublicationRevision" (id,"publicationId",title,"revisionHash","observedAt","publishedAt","publicationType","isTombstone")
      SELECT id,id,title,repeat('a',64),now(),now(),'news',title='Removed story' FROM "Publication" WHERE id LIKE $1`,
      [`${key}%`],
    );
    await db.query(
      `UPDATE "Publication" SET "currentRevisionId"=id WHERE id LIKE $1`,
      [`${key}%`],
    );
    await page.goto(`/news/${key}`);
    const source = main.getByRole("link", {
      name: "Society newsroom",
      exact: true,
    });
    await expect(source).toHaveAttribute("href", `/news?source=${key}`);
    await page.goto(`/news/${key}-excluded`);
    await expect(
      main.getByRole("link", { name: "Organizer A", exact: true }),
    ).toHaveAttribute("href", `/news?source=${key}-excluded`);
    await db.query(
      `INSERT INTO "YoungPublicationLink" VALUES ($1,$2,'verified')`,
      [key, school],
    );
    await page.goto(`/news?source=${key}`);
    await expect(source).toHaveAttribute("href", profile);
    await source.click();
    await expect(main.getByText("Library · West wing")).toBeVisible();
    await expect(
      main.getByRole("link", { name: "Public report" }),
    ).toBeVisible();
    await expect(main).not.toContainText("Removed story");
    await expect(main).not.toContainText("Other group");
    await main.getByRole("link", { name: "Society meeting" }).click();
    await expect(source).toHaveAttribute("href", profile);
  } finally {
    await db.query('DELETE FROM "YoungOrganizationPlace" WHERE "placeKey"=$1', [
      key,
    ]);
    await db.query('DELETE FROM "CampusPlace" WHERE key=$1', [key]);
    await db.query('DELETE FROM "PublicationSource" WHERE id LIKE $1', [
      `${key}%`,
    ]);
    await db.end();
  }
});
