import { expect, test } from "@playwright/test";
import { Client } from "pg";

const endpoint = "/api/admin/suspensions";
const login = {
  data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
};

test("competing suspension decisions retain history and only committed transitions have audits", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const authenticated = await request.post("/api/auth/sign-in/email", login);
    await expect(authenticated).toBeOK();
    const actor = (await authenticated.json()).user.id;
    const userId = (
      await db.query(`SELECT id FROM "User" WHERE email='dev-user@debug.local'`)
    ).rows[0].id;
    const data = { userId, reason: "private reason", note: "private note" };
    expect(
      (await request.post(endpoint, { data: { userId: actor } })).status(),
    ).toBe(400);
    expect(
      (
        await request.post(endpoint, {
          data: { ...data, expiresAt: "2025-02-30" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await request.post(endpoint, { data: { userId: "missing-subject" } })
      ).status(),
    ).toBe(404);
    const pair = await Promise.all([
      request.post(endpoint, { data }),
      request.post(endpoint, {
        data: { ...data, expiresAt: "2099-02-15T08:00:00+08:00" },
      }),
    ]);
    const ids = [];
    for (const [index, r] of pair.entries()) {
      expect(r.status()).toBe(201);
      const { suspension } = await r.json();
      expect(suspension).toMatchObject({
        ...data,
        createdById: actor,
        liftedAt: null,
      });
      if (index === 0) expect(suspension.expiresAt).toBeNull();
      else
        expect(new Date(suspension.expiresAt).toISOString()).toBe(
          "2099-02-15T00:00:00.000Z",
        );
      expect(r.headers().location).toContain(suspension.id);
      ids.push(suspension.id);
    }
    const history = `SELECT id,"userId","createdById","liftedAt","liftedById" FROM "UserSuspension"
      WHERE id=ANY($1::text[]) ORDER BY "liftedAt" NULLS FIRST`;
    const before = (await db.query(history, [ids])).rows;
    expect(before).toHaveLength(2);
    const [current, previous] = before;
    expect(current).toMatchObject({
      userId,
      createdById: actor,
      liftedAt: null,
      liftedById: null,
    });
    expect(previous).toMatchObject({
      userId,
      createdById: actor,
      liftedAt: expect.any(Date),
      liftedById: actor,
    });
    const audits = `SELECT action,"userId","subjectUserId",metadata,channel FROM "AuditLog"
      WHERE "subjectUserId"=$1 AND action IN ('admin_user_suspend','admin_user_unsuspend')
      ORDER BY "createdAt",id`;
    const suspended = {
      action: "admin_user_suspend",
      userId: actor,
      subjectUserId: userId,
      metadata: { reasonProvided: true },
      channel: "rest",
    };
    expect((await db.query(audits, [userId])).rows).toEqual([
      suspended,
      suspended,
    ]);

    await db.query(`ALTER TABLE "AuditLog" ADD CONSTRAINT reject_suspension_audit
      CHECK (action NOT IN ('admin_user_suspend','admin_user_unsuspend')) NOT VALID`);
    expect((await request.post(endpoint, { data })).status()).toBe(500);
    const lift = `${endpoint}/${current.id}`;
    expect((await request.patch(lift)).status()).toBe(500);
    expect((await db.query(history, [ids])).rows).toEqual(before);
    expect((await db.query(audits, [userId])).rows).toEqual([
      suspended,
      suspended,
    ]);
    await db.query(
      'ALTER TABLE "AuditLog" DROP CONSTRAINT reject_suspension_audit',
    );

    // A stale management dialog must not overwrite the original lift or lift a replacement.
    await expect(await request.patch(`${endpoint}/${previous.id}`)).toBeOK();
    expect((await db.query(history, [ids])).rows).toEqual(before);
    const lifts = await Promise.all([request.patch(lift), request.patch(lift)]);
    const replies = [];
    for (const r of lifts) {
      await expect(r).toBeOK();
      replies.push((await r.json()).suspension);
    }
    expect(replies[0]).toMatchObject({
      id: current.id,
      liftedById: actor,
      liftedAt: expect.any(String),
    });
    expect(replies[1]).toEqual(replies[0]);
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS n FROM "UserSuspension" WHERE "userId"=$1 AND "liftedAt" IS NULL`,
          [userId],
        )
      ).rows,
    ).toEqual([{ n: 0 }]);
    expect((await db.query(audits, [userId])).rows).toEqual([
      suspended,
      suspended,
      {
        ...suspended,
        action: "admin_user_unsuspend",
        metadata: { suspensionId: current.id },
      },
    ]);
  } finally {
    await db.end();
  }
});

test("an administrator suspended while waiting cannot finalize a pending decision", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const authenticated = await request.post("/api/auth/sign-in/email", login);
    await expect(authenticated).toBeOK();
    const admin = (await authenticated.json()).user.id;
    await db.query("BEGIN");
    const userId = (
      await db.query(
        `SELECT id FROM "User" WHERE email='dev-user@debug.local' FOR UPDATE`,
      )
    ).rows[0].id;
    const pending = request.post(endpoint, {
      data: { userId, reason: "pending" },
    });
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(`SELECT EXISTS(SELECT FROM pg_locks
        WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`)
            ).rows[0].waiting,
        )
        .toBe(true);
      await db.query(
        `INSERT INTO "UserSuspension"(id,"userId",reason) VALUES ('limit-admin',$1,'suspended during wait')`,
        [admin],
      );
    } finally {
      await db.query("COMMIT");
    }
    const result = await pending;
    expect(result.status()).toBe(403);
    expect(await result.json()).toMatchObject({
      error: "Suspended",
      reason: "suspended during wait",
    });
    expect(
      (
        await db.query(
          `SELECT id FROM "UserSuspension" WHERE "userId"=$1 AND "liftedAt" IS NULL`,
          [userId],
        )
      ).rows,
    ).toEqual([]);
    expect(
      (
        await db.query(
          `SELECT id FROM "AuditLog" WHERE "subjectUserId"=$1 AND action='admin_user_suspend'`,
          [userId],
        )
      ).rows,
    ).toEqual([]);
  } finally {
    await db.end();
  }
});
