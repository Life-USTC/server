import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("a failed core or description read does not poison the next section visit", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    for (const table of ["TeacherAssignment", "Description"]) {
      const jwId = randomInt(50000000, 100000000);
      const url = `/catalog/sections/${jwId}/introduction`;
      await db.query(
        `INSERT INTO "Section" ("jwId", code, "courseId")
         SELECT $1, $2, "courseId" FROM "Section" WHERE "jwId" = 9902001`,
        [jwId, `READ-${jwId}`],
      );
      try {
        await db.query("BEGIN");
        try {
          await db.query("SET LOCAL lock_timeout = '3s'");
          await db.query(`LOCK TABLE "${table}" IN ACCESS EXCLUSIVE MODE`);
          const visit = request.get(url);
          // Cancel only the read waiting on this test's lock, without changing
          // the database role, the application timeout or other connections.
          await expect
            .poll(async () => {
              const result = await db.query(
                `SELECT pg_cancel_backend(pid) AS cancelled FROM pg_locks
               WHERE relation = $1::regclass AND mode = 'AccessShareLock'
                 AND NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`,
                [`"${table}"`],
              );
              return result.rows[0]?.cancelled;
            })
            .toBe(true);
          const failure = await visit;
          expect(failure.status()).toBe(500);
          expect(failure.headers()["x-request-id"]).toBeTruthy();
          expect(await failure.text()).not.toContain("canceling statement");
        } finally {
          await db.query("ROLLBACK");
        }
        const recovered = await request.get(url);
        await expect(recovered).toBeOK();
        expect(await recovered.text()).toContain(`READ-${jwId}`);
      } finally {
        await db.query('DELETE FROM "Section" WHERE "jwId" = $1', [jwId]);
      }
    }
  } finally {
    await db.end();
  }
});
