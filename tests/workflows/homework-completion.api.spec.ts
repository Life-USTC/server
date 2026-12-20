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

test("a pending deletion wins over completion and reopening, including for a suspended owner", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const signed = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(signed).toBeOK();
  const userId = (await signed.json()).user.id;
  const items = [
    { homeworkId: "pending-reopen", completed: false },
    { homeworkId: "still-open", completed: true },
    { homeworkId: "pending-complete", completed: true },
  ];
  const ids = items.map((item) => item.homeworkId);
  try {
    await db.query(
      `INSERT INTO "Homework"(id,title,"updatedAt","sectionId")
       SELECT id, 'Study', now(), 1 FROM unnest($1::text[]) AS homework(id)`,
      [ids],
    );
    await db.query(
      `INSERT INTO "HomeworkCompletion"("userId","homeworkId","completedAt")
      VALUES ($1, 'pending-reopen', '2025-09-15')`,
      [userId],
    );
    await db.query(
      `INSERT INTO "UserSuspension"(id,"userId",reason)
      VALUES ('completion-test',$1,'Private completion remains available')`,
      [userId],
    );

    // Hold the deletion open. The table lock also stops an unguarded writer
    // after its stale read, so both versions commit the deletion first.
    await db.query(`BEGIN;
      UPDATE "Homework" SET "deletedAt"=now() WHERE id IN ('pending-complete','pending-reopen');
      LOCK TABLE "HomeworkCompletion" IN SHARE MODE`);
    const pending = request.put("/api/workspace/homeworks/completions", {
      data: { items },
    });
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(`SELECT EXISTS(
        SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))
      ) AS waiting`)
            ).rows[0].waiting,
        )
        .toBe(true);
    } finally {
      await db.query("COMMIT");
    }
    const response = await pending;
    await expect(response).toBeOK();
    const deleted = { success: false, error: { code: "deleted" } };
    expect((await response.json()).results).toMatchObject([
      { ...items[0], ...deleted },
      { ...items[1], success: true, completedAt: expect.any(String) },
      { ...items[2], ...deleted },
    ]);
    expect(
      (
        await db.query(
          `SELECT "homeworkId", "completedAt" = timestamp '2025-09-15' AS original
      FROM "HomeworkCompletion" WHERE "userId"=$1 AND "homeworkId"=ANY($2)
      ORDER BY "homeworkId"`,
          [userId, ids],
        )
      ).rows,
    ).toEqual([
      { homeworkId: "pending-reopen", original: true },
      { homeworkId: "still-open", original: false },
    ]);
  } finally {
    await db.query("ROLLBACK");
    await db.query(`DELETE FROM "UserSuspension" WHERE id='completion-test'`);
    await db.query(`DELETE FROM "Homework" WHERE id=ANY($1)`, [ids]);
    await db.end();
  }
});

test("subscribed homework pages filter by role, completion, semester and inclusive deadlines before counting", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const signed = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
  });
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query(`
      INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId")
      VALUES (95851,950851,'FLOW-TA',1,1),(95852,950852,'FLOW-REG',1,2);
      INSERT INTO "Homework"(id,title,"updatedAt","sectionId","submissionDueAt")
      VALUES ('expired','Past',now(),95851,'2021-05-01'),
             ('regular','Past',now(),95852,'2021-05-02'),
             ('saved','Done',now(),95851,'2021-05-03'),
             ('upcoming','Future',now(),95851,'2099-05-04'),
             ('undated','Open',now(),95851,NULL)`);
    await db.query(
      `INSERT INTO "UserSectionSubscription"("userId","sectionId",kind)
      VALUES ($1,95851,'teaching_assistant'),($1,95852,'regular')`,
      [user.id],
    );
    const completion = await request.put(
      "/api/workspace/homeworks/saved/completion",
      {
        data: { completed: true },
      },
    );
    await expect(completion).toBeOK();

    const query = `query HomeworkPage($filter: HomeworkFilter, $page: PageInput) {
      workspace { homeworks(filter: $filter, page: $page) {
        items { id completed completionRequired section { jwId semester { id } } }
        pageInfo { total }
      } }
    }`;
    const boundary = "2021-05-02T08:00:00+08:00";
    for (const [filter, page, ids, total] of [
      [{}, 1, ["expired", "regular"], 5],
      [{ completed: false }, 1, ["regular", "upcoming"], 3],
      [{ completed: false }, 2, ["undated"], 3],
      [{ completed: false }, 3, [], 3],
      [{ completed: false, semesterId: 1 }, 1, ["upcoming", "undated"], 2],
      [{ completed: true, semesterId: 1 }, 1, ["saved"], 1],
      [{ dueAtFrom: boundary, dueAtTo: boundary }, 1, ["regular"], 1],
      [{ completed: true, semesterId: 2 }, 1, [], 0],
    ] as const) {
      const response = await request.post("/api/graphql", {
        data: { query, variables: { filter, page: { page, pageSize: 2 } } },
      });
      await expect(response).toBeOK();
      const body = await response.json();
      expect(body.errors).toBeUndefined();
      expect(body.data.workspace.homeworks).toEqual({
        items: ids.map((id) => ({
          id,
          completed: id === "saved",
          completionRequired: id === "regular",
          section:
            id === "regular"
              ? { jwId: 950852, semester: { id: 2 } }
              : { jwId: 950851, semester: { id: 1 } },
        })),
        pageInfo: { total },
      });
    }
    const rest = await request.get(
      "/api/workspace/homeworks?page=1&pageSize=2",
    );
    await expect(rest).toBeOK();
    expect(await rest.json()).toMatchObject({
      data: [
        { id: "expired", completionRequired: false },
        { id: "regular", completionRequired: true },
      ],
      pagination: { total: 5 },
    });
    const token = crypto.randomUUID();
    await db.query('UPDATE "User" SET "calendarFeedToken"=$1 WHERE id=$2', [
      token,
      user.id,
    ]);
    const feed = await request.get(
      `/api/calendar-feeds/${user.id}:${token}.ics`,
    );
    await expect(feed).toBeOK();
    const calendar = await feed.text();
    expect(calendar).toContain("/homework/upcoming");
    expect(calendar).toContain("/homework/regular");
    for (const id of ["expired", "saved", "undated"])
      expect(calendar).not.toContain(`/homework/${id}`);
  } finally {
    await db.end();
  }
});
