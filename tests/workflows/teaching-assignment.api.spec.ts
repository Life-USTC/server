import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("a comment follows the committed teaching assignment across retirement and rollback", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const url = "/api/community/comments";
  const data = {
    targetType: "section-teacher",
    sectionId: 95901,
    teacherId: 1,
    body: "Teaching assignment",
  };
  try {
    await expect(
      await request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
    await db.query(`
      INSERT INTO "Section"(id, "jwId", code, "courseId", "semesterId") VALUES (95901, 950901, 'TEACH', 1, 1);
      INSERT INTO "_SectionTeachers"("A", "B") VALUES (95901, 1);
    `);
    expect((await request.post(url, { data })).status()).toBe(201);
    const state = `SELECT t.id, t."retiredAt" IS NULL AS active,
      (SELECT count(*)::int FROM "Comment" WHERE "sectionTeacherId" = t.id) AS comments
      FROM "SectionTeacher" t WHERE t."sectionId" = 95901 AND t."teacherId" = 1`;
    const first = (await db.query(state)).rows;
    expect(first).toEqual([
      { id: expect.any(Number), active: true, comments: 1 },
    ]);
    const id = first[0].id;

    for (const finish of ["ROLLBACK", "COMMIT"]) {
      await db.query(`BEGIN;
        DELETE FROM "_SectionTeachers" WHERE "A" = 95901 AND "B" = 1;
        UPDATE "SectionTeacher" SET "retiredAt" = now() WHERE "sectionId" = 95901 AND "teacherId" = 1`);
      const pending = request.post(url, {
        data: {
          targetType: data.targetType,
          sectionTeacherId: id,
          body: finish,
        },
      });
      try {
        await expect
          .poll(
            async () =>
              (
                await db.query(`
          SELECT count(*)::int AS waiting FROM pg_locks WHERE NOT granted
            AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`)
              ).rows[0].waiting,
          )
          .toBe(1);
      } finally {
        await db.query(finish);
      }
      expect((await pending).status()).toBe(finish === "ROLLBACK" ? 201 : 404);
      expect((await db.query(state)).rows).toEqual([
        { id, active: finish === "ROLLBACK", comments: 2 },
      ]);
    }
    expect((await request.post(url, { data })).status()).toBe(404);
    await db.query(
      'INSERT INTO "_SectionTeachers"("A", "B") VALUES (95901, 1)',
    );
    expect((await request.post(url, { data })).status()).toBe(201);
    expect((await db.query(state)).rows).toEqual([
      { id, active: true, comments: 3 },
    ]);
    expect(
      (
        await db.query(
          `SELECT has_any_column_privilege('life_ustc_runtime', 'public."_SectionTeachers"', 'UPDATE') AS writable`,
        )
      ).rows,
    ).toEqual([{ writable: false }]);
  } finally {
    await db.end();
  }
});

test("a pending comment holds only its own teaching assignment until commit", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const importer = new Client({ connectionString });
  await db.connect();
  await importer.connect();
  try {
    await expect(
      await request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
    await db.query(
      `INSERT INTO "_SectionTeachers"("A","B") VALUES (2, 1), (2, 2) ON CONFLICT DO NOTHING`,
    );
    await db.query('BEGIN; LOCK TABLE "Comment" IN SHARE MODE');
    const comment = request.post("/api/community/comments", {
      data: {
        targetType: "section-teacher",
        sectionId: 2,
        teacherId: 1,
        body: "Assignment held through commit",
      },
    });
    const waiters = `SELECT count(*)::int AS waiting FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`;
    await expect
      .poll(async () => (await db.query(waiters)).rows[0].waiting)
      .toBe(1);
    await importer.query(
      `BEGIN; SET LOCAL lock_timeout = '10s'; DELETE FROM "_SectionTeachers" WHERE "A"=2 AND "B"=2`,
    );
    const pid = (await importer.query("SELECT pg_backend_pid() AS pid")).rows[0]
      .pid;
    const deletion = importer.query(
      'DELETE FROM "_SectionTeachers" WHERE "A"=2 AND "B"=1',
    );
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(
                `
        SELECT EXISTS(SELECT FROM pg_locks WHERE NOT granted
            AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
            AND pid = ANY(pg_blocking_pids($1))) AS blocked`,
                [pid],
              )
            ).rows[0].blocked,
        )
        .toBe(true);
    } finally {
      await db.query("COMMIT");
    }
    expect((await comment).status()).toBe(201);
    expect((await deletion).rowCount).toBe(1);
    await importer.query(
      `UPDATE "SectionTeacher" SET "retiredAt"=now() WHERE "sectionId"=2 AND "teacherId"=1; COMMIT`,
    );
    expect(
      (
        await db.query(
          `SELECT t."retiredAt" IS NOT NULL AS retired FROM "SectionTeacher" t JOIN "Comment" c ON c."sectionTeacherId"=t.id WHERE c.body='Assignment held through commit'`,
        )
      ).rows,
    ).toEqual([{ retired: true }]);
  } finally {
    await db.end();
    await importer.end();
  }
});
