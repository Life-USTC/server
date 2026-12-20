import { type APIRequestContext, expect, test } from "@playwright/test";
import { Client } from "pg";

async function asAdmin(request: APIRequestContext) {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const db = new Client({ connectionString });
  await db.connect();
  return db;
}

async function userPage(request: APIRequestContext, query: string) {
  const response = await request.get(`/admin/users/__data.json?${query}`);
  await expect(response).toBeOK();
  const node = (await response.json()).nodes.at(-1);
  expect(node.type).toBe("data");
  return JSON.stringify(node.data);
}

test("a concurrent suspension cannot change the badge or total of an in-flight clear page", async ({
  request,
}) => {
  const db = await asAdmin(request);
  const id = crypto.randomUUID();
  const path = `search=${id}&suspension=clear`;
  try {
    await db.query(
      `INSERT INTO "User"(id,name,email,"updatedAt") VALUES ($1,'Visible before suspension',$2,now())`,
      [id, `${id}@example.invalid`],
    );
    const before = await userPage(request, path);
    expect(before).toContain("Visible before suspension");
    // Pause only this row after the page has acquired a snapshot. The
    // administrator check on the same table must still finish normally.
    await db.query(`CREATE POLICY pause_user_page ON "User" AS RESTRICTIVE
      FOR SELECT TO life_ustc_runtime USING (CASE WHEN name='Visible before suspension'
      THEN (SELECT true FROM pg_advisory_xact_lock(2412)) ELSE true END);
      SELECT pg_advisory_lock(2412)`);
    const pending = userPage(request, path);
    try {
      await expect
        .poll(async () => {
          const { rows } = await db.query(`SELECT EXISTS(SELECT FROM pg_locks
          WHERE locktype='advisory' AND NOT granted
          AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`);
          return rows[0].waiting;
        })
        .toBe(true);
      await db.query(
        `INSERT INTO "UserSuspension"(id,"userId",reason) VALUES ($1,$1,'Suspended during read')`,
        [id],
      );
    } finally {
      await db.query("SELECT pg_advisory_unlock(2412)");
    }
    const during = await pending;
    expect(during).not.toContain("Suspended during read");
    expect(during).toBe(before);
    expect(await userPage(request, path)).not.toContain(
      "Visible before suspension",
    );
    expect(
      await userPage(request, `search=${id}&suspension=suspended`),
    ).toContain("Suspended during read");
  } finally {
    await db.query('DROP POLICY IF EXISTS pause_user_page ON "User"');
    await db.query('DELETE FROM "UserSuspension" WHERE id=$1', [id]);
    await db.query('DELETE FROM "User" WHERE id=$1', [id]);
    await db.end();
  }
});

test("user filters combine valid choices, display names, Shanghai dates and active suspensions", async ({
  request,
}) => {
  const db = await asAdmin(request);
  const id = crypto.randomUUID();
  const query = `search=${id}&name=FALLBACK`;
  try {
    await db.query(
      `INSERT INTO "User"(id,name,username,email,"isAdmin","createdAt","updatedAt") VALUES
       ($1,'',$2,$3,false,'2031-01-01 15:59:59.999',now()),
       ($1||'-other','Different',$4,$5,true,'2031-01-01 16:00',now())`,
      [
        id,
        `fallback-${id}`,
        `selected-${id}@example.invalid`,
        `other-fallback-${id}`,
        `other-${id}@example.invalid`,
      ],
    );
    await db.query(
      `INSERT INTO "UserSuspension"(id,"userId","expiresAt","liftedAt",reason) VALUES
       ($1,$1,'2001-01-01',NULL,'Expired reason'),
       ($1||'-history',$1,NULL,now(),'Lifted reason'),
       ($1||'-other',$1||'-other',NULL,NULL,'Permanent reason')`,
      [id],
    );
    const selected = `selected-${id}@example.invalid`;
    const data = await userPage(
      request,
      `${query}&role=unknown,user&suspension=clear&createdAt=2031-01-02&createdAtOp=ne`,
    );
    expect(data).toContain(selected);
    expect(data).not.toContain("Expired reason");
    expect(data).not.toContain("Lifted reason");
    expect(await userPage(request, query)).not.toContain("Permanent reason");
    expect(
      await userPage(
        request,
        `search=${id}&role=admin&suspension=suspended&createdAt=2031-01-02`,
      ),
    ).toContain("Permanent reason");
    for (const filter of [
      "role=unknown",
      "role=%2C",
      "suspension=unknown",
      "createdAt=2031-02-29",
      "createdAt=2031-01-02",
    ]) {
      expect(
        await userPage(request, `${query}&${filter}`),
        filter,
      ).not.toContain(selected);
    }
  } finally {
    const ids = [id, `${id}-other`];
    await db.query(
      'DELETE FROM "UserSuspension" WHERE "userId"=ANY($1::text[])',
      [ids],
    );
    await db.query('DELETE FROM "User" WHERE id=ANY($1::text[])', [ids]);
    await db.end();
  }
});

test("REST user pages keep tied IDs, totals beyond the last page and the public list projection", async ({
  request,
}) => {
  const db = await asAdmin(request);
  const id = crypto.randomUUID();
  const ids = [`${id}-c`, `${id}-b`, `${id}-a`];
  try {
    await db.query(
      `INSERT INTO "User"(id,name,email,"createdAt","updatedAt")
       SELECT x,x,x||'@example.invalid','2031-01-01',now() FROM unnest($1::text[]) x`,
      [ids],
    );
    await db.query(
      `INSERT INTO "UserSuspension"(id,"userId",reason) VALUES ($1,$1,'Private badge')`,
      [ids[0]],
    );
    // At two rows per page, the last request starts at offset 2^31.
    for (const page of [1, 2, 3, 2 ** 30 + 1]) {
      const result = await request.get(
        `/api/admin/users?search=${id}&page=${page}&pageSize=2`,
      );
      await expect(result).toBeOK();
      const { data, pagination } = await result.json();
      expect(pagination).toEqual({
        page,
        pageSize: 2,
        total: 3,
        totalPages: 2,
      });
      expect(data.map((user: { id: string }) => user.id)).toEqual(
        ids.slice((page - 1) * 2, page * 2),
      );
      for (const item of data) {
        expect(Object.keys(item).sort()).toEqual([
          "createdAt",
          "email",
          "id",
          "isAdmin",
          "name",
          "username",
        ]);
      }
    }
  } finally {
    await db.query('DELETE FROM "UserSuspension" WHERE id=$1', [ids[0]]);
    await db.query('DELETE FROM "User" WHERE id=ANY($1::text[])', [ids]);
    await db.end();
  }
});
