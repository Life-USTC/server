import { expect, test } from "@playwright/test";
import { Client } from "pg";

const moderation = "/admin/moderation";
const otherTabs = ["descriptions", "homeworks", "suspensions"];
const login = {
  data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
};
const insertComment = `INSERT INTO "Comment"
  (id,body,"userId","courseId","isAnonymous","updatedAt")
  SELECT $1,$2,u.id,c.id,true,now()
  FROM "User" u CROSS JOIN "Course" c
  WHERE u.email='dev-user@debug.local' LIMIT 1`;

test("only the comments queue reads and audits anonymous authors", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const id = crypto.randomUUID();
  const body = `anonymous-body-${id}`;
  const audits = `SELECT "userId",channel,"targetType","targetId" FROM "AuditLog"
    WHERE action='admin_comment_identity_reveal' AND "targetId"=$1 ORDER BY "createdAt", channel DESC`;
  try {
    await db.query(insertComment, [id, body]);
    const anon = await request.get(moderation, { maxRedirects: 0 });
    expect(anon.status()).toBe(303);
    await expect(
      await request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
    for (const tab of ["comments", ...otherTabs])
      expect((await request.get(`${moderation}?tab=${tab}`)).status()).toBe(
        403,
      );

    const session = await request.post("/api/auth/sign-in/email", login);
    await expect(session).toBeOK();
    const actor = (await session.json()).user.id;
    for (const tab of otherTabs) {
      const response = await request.get(`${moderation}?tab=${tab}`);
      await expect(response).toBeOK();
      expect(await response.text()).not.toContain(body);
    }
    expect((await db.query(audits, [id])).rows).toEqual([]);

    const page = await request.get(`${moderation}?tab=comments`);
    await expect(page).toBeOK();
    expect(await page.text()).toContain(body);
    const target = { userId: actor, targetType: "comment", targetId: id };
    expect((await db.query(audits, [id])).rows).toEqual([
      { ...target, channel: "web" },
    ]);
    const api = await request.get("/api/admin/comments");
    await expect(api).toBeOK();
    expect((await api.json()).data).toContainEqual(
      expect.objectContaining({ id, body, isAnonymous: true }),
    );
    expect((await db.query(audits, [id])).rows).toEqual([
      { ...target, channel: "web" },
      { ...target, channel: "rest" },
    ]);

    await db.query('INSERT INTO "UserSuspension"(id,"userId") VALUES ($1,$2)', [
      id,
      actor,
    ]);
    for (const tab of otherTabs) {
      const response = await request.get(`${moderation}?tab=${tab}`);
      await expect(response).toBeOK();
      expect(await response.text()).not.toContain(body);
    }
    for (const path of [
      moderation,
      `${moderation}?tab=unknown`,
      "/api/admin/comments",
    ]) {
      const denied = await request.get(path);
      expect(denied.status()).toBe(403);
      expect(await denied.text()).not.toContain(body);
    }
    expect((await db.query(audits, [id])).rows).toHaveLength(2);
  } finally {
    await db.query('DELETE FROM "UserSuspension" WHERE id=$1', [id]);
    await db.query('DELETE FROM "Comment" WHERE id=$1', [id]);
    await db.end();
  }
});

test("failed identity auditing blocks comment disclosure without blocking other moderation queues", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const id = crypto.randomUUID();
  const body = `audit-failure-${id}`;
  try {
    await expect(await request.post("/api/auth/sign-in/email", login)).toBeOK();
    await db.query(insertComment, [id, body]);
    await db.query(`ALTER TABLE "AuditLog" ADD CONSTRAINT reject_reveal
      CHECK (action <> 'admin_comment_identity_reveal') NOT VALID`);
    for (const path of [moderation, "/api/admin/comments"]) {
      const response = await request.get(path);
      expect(response.status()).toBe(500);
      expect(await response.text()).not.toContain(body);
    }
    for (const tab of otherTabs)
      await expect(await request.get(`${moderation}?tab=${tab}`)).toBeOK();
  } finally {
    await db.query(
      'ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS reject_reveal',
    );
    await db.query('DELETE FROM "Comment" WHERE id=$1', [id]);
    await db.end();
  }
});

test("the web cap and REST pages pick the same newest comments when timestamps tie", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const prefix = crypto.randomUUID();
  const ids = Array.from(
    { length: 51 },
    (_, i) => `${prefix}-${String(50 - i).padStart(2, "0")}`,
  );
  try {
    await expect(await request.post("/api/auth/sign-in/email", login)).toBeOK();
    await db.query(
      `INSERT INTO "Comment"(id,body,"userId","courseId","isAnonymous","createdAt","updatedAt")
      SELECT v, v, u.id, c.id, true, '2031-01-01',now()
      FROM unnest($1::text[]) v CROSS JOIN "User" u CROSS JOIN (SELECT id FROM "Course" LIMIT 1) c
      WHERE u.email='dev-user@debug.local'`,
      [ids.toReversed()],
    );
    const web = await request.get(
      `${moderation}?tab=comments&content=${prefix}`,
    );
    await expect(web).toBeOK();
    const content = await web.text();
    expect(content.includes(ids[0])).toBe(true);
    expect(content.includes(ids[50])).toBe(false);
    // Also check which identities were released, independently of the rendered table.
    const audited = await db.query(
      `SELECT "targetId" AS id FROM "AuditLog"
      WHERE action='admin_comment_identity_reveal' AND channel='web'
        AND starts_with("targetId",$1) ORDER BY "targetId" DESC`,
      [prefix],
    );
    expect(audited.rows.map((row) => row.id)).toEqual(ids.slice(0, 50));
    const first = await request.get("/api/admin/comments?pageSize=50");
    const second = await request.get("/api/admin/comments?pageSize=50&page=2");
    await expect(first).toBeOK();
    await expect(second).toBeOK();
    expect(
      (await first.json()).data.map((row: { id: string }) => row.id),
    ).toEqual(ids.slice(0, 50));
    expect((await second.json()).data[0].id).toBe(ids[50]);
  } finally {
    await db.query('DELETE FROM "Comment" WHERE id=ANY($1::text[])', [ids]);
    await db.end();
  }
});

test("an overlapping edit cannot mix a comment, author and total from different snapshots", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const userId = crypto.randomUUID();
  const first = crypto.randomUUID();
  const next = crypto.randomUUID();
  const path = "/api/admin/comments?pageSize=1";
  const add = `INSERT INTO "Comment"(id,body,"userId","courseId","createdAt","updatedAt")
             SELECT $1,$2,$3,id,$4,now() FROM "Course" LIMIT 1`;
  try {
    await expect(await request.post("/api/auth/sign-in/email", login)).toBeOK();
    await db.query(
      `INSERT INTO "User"(id,name,email,"updatedAt") VALUES ($1,'First',$2,now())`,
      [userId, `${userId}@example.invalid`],
    );
    await db.query(add, [first, "Old", userId, "2031-01-02"]);
    const baseline = await request.get(path);
    await expect(baseline).toBeOK();
    const before = await baseline.json();
    expect(before.data).toMatchObject([
      { id: first, body: "Old", user: { name: "First" } },
    ]);
    await db.query(`CREATE POLICY pause_moderation_page ON "Comment"
      AS RESTRICTIVE FOR SELECT TO life_ustc_runtime
      USING ((SELECT true FROM pg_advisory_xact_lock(2406)));
      SELECT pg_advisory_lock(2406)`);
    const pending = request.get(path);
    try {
      await expect
        .poll(async () => {
          const { rows } = await db.query(`SELECT EXISTS(SELECT FROM pg_locks
          WHERE locktype='advisory' AND NOT granted
          AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`);
          return rows[0].waiting;
        })
        .toBe(true);
      await db.query("BEGIN");
      try {
        await db.query(`UPDATE "Comment" SET body='New' WHERE id=$1`, [first]);
        await db.query(`UPDATE "User" SET name='Second' WHERE id=$1`, [userId]);
        await db.query(add, [next, "Older", userId, "2031-01-01"]);
        await db.query("COMMIT");
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      }
    } finally {
      await db.query("SELECT pg_advisory_unlock(2406)");
    }
    const during = await pending;
    await expect(during).toBeOK();
    expect(await during.json()).toEqual(before);
    const after = await request.get(path);
    await expect(after).toBeOK();
    expect(await after.json()).toMatchObject({
      data: [{ id: first, body: "New", user: { name: "Second" } }],
      pagination: { total: before.pagination.total + 1 },
    });
  } finally {
    await db.query('DROP POLICY IF EXISTS pause_moderation_page ON "Comment"');
    await db.query('DELETE FROM "Comment" WHERE id=ANY($1::text[])', [
      [first, next],
    ]);
    await db.query('DELETE FROM "User" WHERE id=$1', [userId]);
    await db.end();
  }
});

test("an unknown category cannot expand a queue or trigger an anonymous reveal", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const id = crypto.randomUUID();
  const marker = `filtered-${crypto.randomUUID()}`;
  const revealCount = async () =>
    (
      await db.query(
        `SELECT id FROM "AuditLog" WHERE action='admin_comment_identity_reveal' AND "targetId"=$1`,
        [id],
      )
    ).rowCount;
  try {
    await expect(await request.post("/api/auth/sign-in/email", login)).toBeOK();
    await db.query(insertComment, [id, marker]);
    await db.query(
      `INSERT INTO "Homework"(id,title,"sectionId","updatedAt")
       SELECT $1,$2,id,now() FROM "Section" LIMIT 1`,
      [id, marker],
    );
    await db.query(
      `INSERT INTO "Description"(id,content,"homeworkId","updatedAt") VALUES ($1,$2,$1,now())`,
      [id, marker],
    );
    await db.query(
      `INSERT INTO "UserSuspension"(id,"userId",reason)
       SELECT $1,id,$2 FROM "User" WHERE email='dev-user@debug.local'`,
      [id, marker],
    );
    const fields = [
      ["comments", "isAnonymous", "true"],
      ["comments", "status", "active"],
      ["descriptions", "descriptionContent", "withContent"],
      ["descriptions", "descriptionTarget", "homework"],
      ["homeworks", "status", "active"],
      ["suspensions", "status", "active"],
      ["suspensions", "permanent", "true"],
    ];
    for (const selected of [false, true]) {
      for (const [tab, key, valid] of fields) {
        const params = new URLSearchParams({
          tab,
          search: marker,
          status: "all",
          [key]: selected ? `unknown,${valid}` : "unknown",
        });
        const response = await request.get(
          `${moderation}/__data.json?${params}`,
        );
        await expect(response).toBeOK();
        const node = (await response.json()).nodes.at(-1);
        expect(node.type).toBe("data");
        expect(JSON.stringify(node.data).includes(id), `${tab} ${key}`).toBe(
          selected,
        );
      }
      expect(await revealCount()).toBe(selected ? 2 : 0);
    }
  } finally {
    await db.query('DELETE FROM "UserSuspension" WHERE id=$1', [id]);
    await db.query('DELETE FROM "Description" WHERE id=$1', [id]);
    await db.query('DELETE FROM "Homework" WHERE id=$1', [id]);
    await db.query('DELETE FROM "Comment" WHERE id=$1', [id]);
    await db.end();
  }
});
