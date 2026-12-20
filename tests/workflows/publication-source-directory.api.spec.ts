import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("directory counts and dates follow the current readable revisions", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const id = `directory-${randomUUID()}`;
  const empty = `${id}-empty`;
  const disabled = `${id}-disabled`;
  const discovery = `${id}-discovery`;
  const ids = [id, empty, disabled, discovery];
  await db.connect();
  try {
    const deepPageTotal = async (filter: string) => {
      const response = await request.get(
        `/api/publications?page=100000&pageSize=5${filter}`,
      );
      await expect(response).toBeOK();
      const { data, pagination } = await response.json();
      expect(data).toEqual([]);
      return pagination.total as number;
    };
    const news = await deepPageTotal("&type=news");
    const notices = await deepPageTotal("&type=notice");
    const foldedNotices = async () => {
      const response = await request.get("/api/publications", {
        params: { query: "通知", fold: "1", pageSize: 1 },
      });
      await expect(response).toBeOK();
      return (await response.json()).pagination.total as number;
    };
    const initialGroups = await foldedNotices();
    await db.query(
      `INSERT INTO "PublicationSource"
         (id, name, "allowedHosts", enabled, "discoveryOnly", "updatedAt")
       SELECT key, key, ARRAY['directory.example'], key <> $2, key = $3, now()
       FROM unnest($1::text[]) AS key`,
      [ids, disabled, discovery],
    );
    await db.query(
      `INSERT INTO "Publication"
         (id, "sourceId", "canonicalUrl", title, "publishedAt", "publicationType", "deletedAt", "updatedAt")
       SELECT $1 || item, $1, 'https://directory.example/' || item, item,
              CASE item WHEN 'undated' THEN NULL WHEN 'dated' THEN DATE '2025-05-01'
                        ELSE DATE '2026-01-01' END,
              (CASE WHEN item = 'hidden' THEN 'other' ELSE 'notice' END)::"PublicationType",
              CASE WHEN item = 'deleted' THEN now() END, now()
       FROM unnest(ARRAY['dated','undated','hidden','deleted','missing','private','withdrawn']) AS item`,
      [id],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"
         (id, "publicationId", title, "revisionHash", "observedAt", "publishedAt", "publicationType", "isTombstone")
       SELECT id, id, title, repeat('b',64), now(), "publishedAt",
              (CASE WHEN title = 'private' THEN 'other' ELSE 'news' END)::"PublicationType",
              title = 'withdrawn'
       FROM "Publication" WHERE "sourceId" = $1 AND title <> 'missing'`,
      [id],
    );
    await db.query(
      `UPDATE "Publication" SET "currentRevisionId" = id
       WHERE "sourceId" = $1 AND title <> 'missing'`,
      [id],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"
         (id, "publicationId", title, "revisionHash", "observedAt", "publicationType", "isTombstone")
       VALUES ($1, $2, 'withdrawal', repeat('c',64), now(), 'notice', true)`,
      [`${id}-removed`, `${id}dated`],
    );

    for (const withdrawn of [false, true]) {
      if (withdrawn) {
        await db.query(
          'UPDATE "Publication" SET "currentRevisionId" = $1 WHERE id = $2',
          [`${id}-removed`, `${id}dated`],
        );
      }
      const list = await request.get(`/api/publications?source=${id}`);
      await expect(list).toBeOK();
      const { data } = await list.json();
      expect(data.map((p: { id: string }) => p.id).sort()).toEqual(
        withdrawn ? [`${id}undated`] : [`${id}dated`, `${id}undated`],
      );
      expect(data[0].revision.publishedAt).toBe(
        withdrawn ? null : "2025-05-01T08:00:00+08:00",
      );
      expect(await deepPageTotal("&type=notice&query=新闻")).toBe(
        notices + data.length,
      );
      expect(await deepPageTotal("")).toBe(news + notices + data.length);
      // Only the visible, distinct titles belong to the folded first page total.
      expect(await foldedNotices()).toBe(initialGroups + data.length);
      const directory = await request.get("/api/publications/sources");
      await expect(directory).toBeOK();
      const { groups } = await directory.json();
      const sources = groups
        .flatMap((group: { sources: unknown[] }) => group.sources)
        .filter((row: { id: string }) => ids.includes(row.id));
      expect(sources).toEqual([
        expect.objectContaining({
          id,
          hosts: ["directory.example"],
          publicationCount: data.length,
          lastPublishedAt: data[0].revision.publishedAt,
        }),
        expect.objectContaining({
          id: empty,
          publicationCount: 0,
          lastPublishedAt: null,
        }),
      ]);
    }

    // A revision can change without any update of the publication pointer.
    await db.query(
      'UPDATE "PublicationRevision" SET "isTombstone" = false WHERE id = $1',
      [`${id}-removed`],
    );
    await db.query(
      `UPDATE "Publication" SET "sourceId" = $2,
         "publishedAt" = CASE WHEN title = 'undated' THEN DATE '2025-06-01' ELSE "publishedAt" END
       WHERE "sourceId" = $1 AND title IN ('dated', 'undated', 'withdrawn')`,
      [id, empty],
    );
    for (const remove of [false, true]) {
      if (remove) {
        await db.query('DELETE FROM "PublicationRevision" WHERE id = $1', [
          `${id}undated`,
        ]);
      }
      expect(await foldedNotices()).toBe(initialGroups + (remove ? 1 : 2));
      const directory = await request.get("/api/publications/sources");
      await expect(directory).toBeOK();
      const { groups } = await directory.json();
      const sources = groups.flatMap((g: { sources: unknown[] }) => g.sources);
      expect(sources).toContainEqual(
        expect.objectContaining({
          id,
          publicationCount: 0,
          lastPublishedAt: null,
        }),
      );
      expect(sources).toContainEqual(
        expect.objectContaining({
          id: empty,
          publicationCount: remove ? 1 : 2,
          lastPublishedAt: remove
            ? "2025-05-01T08:00:00+08:00"
            : "2025-06-01T08:00:00+08:00",
        }),
      );
    }
    // A type-only edit changes the effective type even if the revision keeps
    // its old type. Directory eligibility does not affect the public list.
    await db.query(
      `UPDATE "Publication" SET "publicationType" = 'news' WHERE id = $1`,
      [`${id}dated`],
    );
    expect(await deepPageTotal("&query=新闻")).toBe(news + 1);
    expect(await deepPageTotal("&type=notice")).toBe(notices);
    expect(await foldedNotices()).toBe(initialGroups);
    await db.query('UPDATE "Publication" SET "sourceId" = $1 WHERE id = $2', [
      disabled,
      `${id}dated`,
    ]);
    expect(await deepPageTotal("&type=news")).toBe(news + 1);
  } finally {
    try {
      await db.query(
        'DELETE FROM "PublicationSource" WHERE id = ANY($1::text[])',
        [ids],
      );
    } finally {
      await db.end();
    }
  }
});
