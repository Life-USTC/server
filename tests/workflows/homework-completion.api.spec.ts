import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("concurrent REST and GraphQL completion retries share the first timestamp", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const id = "homework-replay";
  const batch = "/api/workspace/homeworks/completions";
  const single = `/api/workspace/homeworks/${id}/completion`;
  try {
    const login = await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    });
    await expect(login).toBeOK();
    const userId = (await login.json()).user.id;
    await db.query(
      `INSERT INTO "Homework"(id, title, "updatedAt","sectionId")
      VALUES ($1, 'Study', now(), 1), ('second', 'Review', now(), 1)`,
      [id],
    );
    // Keep the first insert pending until the other channel has also entered its write.
    await db.query('BEGIN; LOCK TABLE "HomeworkCompletion" IN SHARE MODE');
    const waiting = `WITH RECURSIVE queue(pid) AS (
      SELECT pg_backend_pid()
      UNION
      SELECT l.pid FROM queue q JOIN pg_locks l ON q.pid = ANY(pg_blocking_pids(l.pid))
      WHERE NOT l.granted
    ) SELECT count(*)::int - 1 AS waiting FROM queue`;
    const rest = request.put(single, { data: { completed: true } });
    await expect
      .poll(async () => (await db.query(waiting)).rows[0].waiting)
      .toBe(1);
    const graphql = request.post("/api/graphql", {
      data: {
        query:
          "mutation ($id:ID!) { homeworkCompletionSet(completed:true,homeworkId:$id) { homeworkId completed completedAt } }",
        variables: { id },
      },
    });
    try {
      await expect
        .poll(async () => (await db.query(waiting)).rows[0].waiting)
        .toBe(2);
    } finally {
      await db.query("COMMIT");
    }
    const response = await rest;
    await expect(response).toBeOK();
    const first = await response.json();
    expect(first).toEqual({ completed: true, completedAt: expect.any(String) });
    const reply = await graphql;
    await expect(reply).toBeOK();
    const body = await reply.json();
    expect(body.errors).toBeUndefined();
    expect(body.data.homeworkCompletionSet).toEqual({
      homeworkId: id,
      completed: true,
      completedAt: new Date(first.completedAt).toISOString(),
    });
    const saved = `SELECT "userId","completedAt" AT TIME ZONE 'UTC' AS "completedAt" FROM "HomeworkCompletion" WHERE "homeworkId" = $1`;
    expect((await db.query(saved, [id])).rows).toEqual([
      { userId, completedAt: new Date(first.completedAt) },
    ]);

    const items = [
      { homeworkId: id, completed: true },
      { homeworkId: "second", completed: true },
    ];
    const replay = await request.put(batch, { data: { items } });
    await expect(replay).toBeOK();
    expect((await replay.json()).results[0]).toEqual({
      success: true,
      homeworkId: id,
      ...first,
    });

    await db.query('BEGIN; LOCK TABLE "HomeworkCompletion" IN SHARE MODE');
    const reopen = request.put(batch, {
      data: { items: items.map((item) => ({ ...item, completed: false })) },
    });
    await expect
      .poll(async () => (await db.query(waiting)).rows[0].waiting)
      .toBe(1);
    const repeat = request.put(batch, { data: { items: items.toReversed() } });
    try {
      await expect
        .poll(async () => (await db.query(waiting)).rows[0].waiting)
        .toBe(2);
    } finally {
      await db.query("COMMIT");
    }
    expect((await (await reopen).json()).results).toEqual(
      items.map(({ homeworkId }) => ({
        success: true,
        homeworkId,
        completed: false,
        completedAt: null,
      })),
    );
    const results = (await (await repeat).json()).results;
    expect(results).toEqual(
      items.toReversed().map((item) => ({
        ...item,
        success: true,
        completedAt: expect.any(String),
      })),
    );
    expect(Date.parse(results[1].completedAt)).toBeGreaterThan(
      Date.parse(first.completedAt),
    );
    expect((await db.query(saved, [id])).rows).toEqual([
      { userId, completedAt: new Date(results[1].completedAt) },
    ]);
  } finally {
    await db.end();
  }
});

test("completion batches preserve order and other owners, and roll back unexpected errors", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const batch = "/api/workspace/homeworks/completions";
  try {
    const login = await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    });
    await expect(login).toBeOK();
    const userId = (await login.json()).user.id;
    await db.query(`
      INSERT INTO "Homework"(id,title,"updatedAt","sectionId","deletedAt")
        SELECT 'batch-'||n,'Study',now(),1,CASE WHEN n=101 THEN now() END FROM generate_series(1,101) AS n;
      INSERT INTO "HomeworkCompletion"("userId","homeworkId","completedAt")
        SELECT id,'batch-1','2025-09-15' FROM "User" WHERE email='dev-admin@debug.local';
    `);
    const items = Array.from({ length: 100 }, (_, i) => ({
      homeworkId: `batch-${100 - i}`,
      completed: true,
    }));
    const res = await request.put(batch, { data: { items } });
    await expect(res).toBeOK();
    const results = (await res.json()).results;
    expect(results).toEqual(
      items.map((item) => ({
        ...item,
        success: true,
        completedAt: expect.any(String),
      })),
    );
    const mixed = [
      { homeworkId: "batch-1", completed: false },
      { homeworkId: "batch-101", completed: true },
      { homeworkId: "missing", completed: false },
      items[0],
    ];
    const partial = await request.put(batch, { data: { items: mixed } });
    await expect(partial).toBeOK();
    expect((await partial.json()).results).toEqual([
      { ...mixed[0], success: true, completedAt: null },
      {
        ...mixed[1],
        success: false,
        error: { code: "deleted", message: "Homework is deleted" },
      },
      {
        ...mixed[2],
        success: false,
        error: { code: "not_found", message: "Homework not found" },
      },
      results[0],
    ]);
    expect(
      (
        await db.query(
          `SELECT "userId" <> $1 AS foreign_owner, "completedAt" AT TIME ZONE 'UTC' AS "completedAt" FROM "HomeworkCompletion" WHERE "homeworkId"='batch-1'`,
          [userId],
        )
      ).rows,
    ).toEqual([
      { foreign_owner: true, completedAt: new Date("2025-09-15T00:00:00Z") },
    ]);
    await db.query(
      `ALTER TABLE "HomeworkCompletion" ADD CONSTRAINT deny_one CHECK ("homeworkId"<>'batch-1') NOT VALID`,
    );
    const failed = await request.put(batch, {
      data: { items: [{ ...items[0], completed: false }, items[99]] },
    });
    expect(failed.status()).toBe(500);
    expect(
      (
        await db.query(
          `SELECT "completedAt" AT TIME ZONE 'UTC' AS "completedAt" FROM "HomeworkCompletion" WHERE "userId"=$1 AND "homeworkId"='batch-100'`,
          [userId],
        )
      ).rows,
    ).toEqual([{ completedAt: new Date(results[0].completedAt) }]);
  } finally {
    await db.end();
  }
});
