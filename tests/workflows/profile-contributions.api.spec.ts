import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("a public profile groups contributions by Shanghai day and excludes deleted comments", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const path = "/api/community/users/dev-user";
  const initial = await request.get(path);
  await expect(initial).toBeOK();
  const before = await initial.json();
  const ids = Array.from({ length: 3 }, () => crypto.randomUUID());
  await db.connect();
  try {
    const { rows } = await db.query(
      `
      WITH boundary AS (
        SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Shanghai') - interval '8 hours' AS midnight
      )
      INSERT INTO "Comment" (id, "rootId", body, "sectionId", "userId", status, "createdAt", "updatedAt")
      SELECT id, id, id, 1, $2,
        CASE WHEN i = 3 THEN 'deleted' ELSE 'active' END::"CommentStatus",
        midnight + (i - 2) * interval '1 second', now()
      FROM unnest($1::text[]) WITH ORDINALITY AS comments(id, i), boundary
      RETURNING to_char("createdAt" + interval '8 hours', 'YYYY-MM-DD') AS day
    `,
      [ids, before.user.id],
    );
    const response = await request.get(path);
    await expect(response).toBeOK();
    const after = await response.json();
    expect(after.totalContributions).toBe(before.totalContributions + 2);
    const days = new Set(rows.map((row) => row.day));
    expect(days.size).toBe(2);
    expect(after.weeks.flat()).toEqual(
      before.weeks
        .flat()
        .map(({ date, count }: { date: string; count: number }) => ({
          date,
          count: count + Number(days.has(date)),
        })),
    );
  } finally {
    await db.query('DELETE FROM "Comment" WHERE id = ANY($1::text[])', [ids]);
    await db.end();
  }
});
