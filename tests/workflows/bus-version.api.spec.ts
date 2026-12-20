import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("competing timetable actions preserve the winner and audit only committed changes", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const login = await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    });
    await expect(login).toBeOK();
    const admin = (await login.json()).user.id;
    await db.query(`
      INSERT INTO "BusScheduleVersion"(id, key, title, checksum, "rawJson", "isEnabled", "updatedAt")
      VALUES (89210,'alternate','Private title','new-bus','{}',false,now()),
             (89211,'older','Private title','old-bus','{}',false,now());
      ALTER TABLE "AuditLog" ADD CONSTRAINT fail_version_audit
        CHECK (action NOT IN ('admin_bus_version_activate', 'admin_bus_version_delete')) NOT VALID;
    `);
    const headers = {
      accept: "application/json",
      "x-sveltekit-action": "true",
    };
    const activate = "/admin/bus?/activateVersion";
    const remove = "/admin/bus?/deleteVersion";
    const versions =
      'SELECT id, "isEnabled" FROM "BusScheduleVersion" ORDER BY id';
    const initial = (await db.query(versions)).rows;
    for (const action of [activate, remove]) {
      expect(
        (
          await request.post(action, { headers, form: { id: "89210" } })
        ).status(),
      ).toBe(500);
      expect((await db.query(versions)).rows).toEqual(initial);
    }
    await db.query('ALTER TABLE "AuditLog" DROP CONSTRAINT fail_version_audit');

    // The second writer queues behind the first. Follow only this session's
    // chain, since another database can have the same relation OID.
    const waiting = `WITH RECURSIVE queue(pid) AS (
      SELECT pg_backend_pid()
      UNION
      SELECT l.pid FROM queue q JOIN pg_locks l ON q.pid = ANY(pg_blocking_pids(l.pid))
      WHERE NOT l.granted
    ) SELECT count(*)::int - 1 AS waiting FROM queue`;
    for (const [id, first, second, rejected] of [
      ["89210", activate, remove, 400],
      ["89211", remove, activate, 404],
    ] as const) {
      await db.query("BEGIN");
      await db.query(
        'SELECT id FROM "BusScheduleVersion" WHERE id = $1 FOR UPDATE',
        [id],
      );
      const options = { headers, form: { id } };
      const winner = request.post(first, options);
      await expect
        .poll(async () => (await db.query(waiting)).rows[0].waiting)
        .toBe(1);
      const loser = request.post(second, options);
      try {
        await expect
          .poll(async () => (await db.query(waiting)).rows[0].waiting)
          .toBe(2);
      } finally {
        await db.query("COMMIT");
      }
      expect((await winner).status()).toBe(200);
      expect((await loser).status()).toBe(rejected);
      expect(
        (
          await db.query(
            'SELECT id FROM "BusScheduleVersion" WHERE "isEnabled"',
          )
        ).rows,
      ).toEqual([{ id: 89210 }]);
    }
    expect((await db.query(versions)).rows).toEqual([
      { id: 1, isEnabled: false },
      { id: 89210, isEnabled: true },
    ]);
    expect(
      (
        await db.query(`SELECT action, "userId", "targetId", channel
      FROM "AuditLog" WHERE "targetType"='bus_schedule_version' AND "targetId" IN ('89210','89211')
      ORDER BY "targetId"`)
      ).rows,
    ).toEqual([
      {
        action: "admin_bus_version_activate",
        userId: admin,
        targetId: "89210",
        channel: "web",
      },
      {
        action: "admin_bus_version_delete",
        userId: admin,
        targetId: "89211",
        channel: "web",
      },
    ]);
  } finally {
    await db.end();
  }
});
